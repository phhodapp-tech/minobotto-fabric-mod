package tech.phhodapp.minobotto;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonObject;
import net.fabricmc.loader.api.FabricLoader;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;

/**
 * Manages the external MinoBotto Node/Mineflayer process lifecycle:
 * - writes server.json with the exact live LAN port
 * - spawns play.sh cleanly with log redirection
 * - terminates the full process tree on stop or world exit
 */
public final class BotProcessManager {
	private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
	private static final ScheduledExecutorService SCHEDULER = Executors.newSingleThreadScheduledExecutor(r -> {
		Thread t = new Thread(r, "minobotto-launcher");
		t.setDaemon(true);
		return t;
	});

	private static Process activeProcess;
	private static ScheduledFuture<?> pendingStart;
	private static int activePort = -1;

	private BotProcessManager() {
	}

	public static synchronized boolean isRunning() {
		return activeProcess != null && activeProcess.isAlive();
	}

	public static synchronized long activePid() {
		return isRunning() ? activeProcess.pid() : -1L;
	}

	public static synchronized int activePort() {
		return activePort;
	}

	public static synchronized void scheduleStart(int port, String minecraftVersion, boolean allowCommands) {
		cancelPending();
		MinoBottoConfig cfg = MinoBottoConfig.get();
		activePort = port;
		writeServerJson(cfg, port, minecraftVersion, allowCommands || cfg.allowCheats);

		if (isRunning()) {
			MinoBottoMod.LOGGER.info("MinoBotto already running (PID {}), restarting for port {}", activeProcess.pid(), port);
			stop();
		}

		long delay = cfg.startupDelayMs;
		pendingStart = SCHEDULER.schedule(() -> startNow(port), delay, TimeUnit.MILLISECONDS);
	}

	public static synchronized String startNow(int port) {
		cancelPending();
		MinoBottoConfig cfg = MinoBottoConfig.get();
		if (port > 0) {
			activePort = port;
		}
		if (isRunning()) {
			return "MinoBotto läuft bereits (PID " + activeProcess.pid() + ").";
		}

		Path script = Path.of(cfg.playScriptPath);
		if (!Files.exists(script)) {
			String msg = "Start-Skript nicht gefunden: " + script;
			MinoBottoMod.LOGGER.error(msg);
			return msg;
		}

		try {
			Path logDir = FabricLoader.getInstance().getGameDir().resolve("logs");
			Files.createDirectories(logDir);
			Path logFile = logDir.resolve("minobotto-mod.log");

			ProcessBuilder pb = new ProcessBuilder("/bin/sh", script.toString());
			pb.directory(script.getParent().toFile());
			pb.redirectErrorStream(true);
			pb.redirectOutput(ProcessBuilder.Redirect.appendTo(logFile.toFile()));

			activeProcess = pb.start();
			MinoBottoMod.LOGGER.info("Started MinoBotto (PID {}) for port {} (log: {})", activeProcess.pid(), activePort, logFile);
			return "MinoBotto gestartet (PID " + activeProcess.pid() + ", Port " + activePort + ")!";
		} catch (IOException e) {
			MinoBottoMod.LOGGER.error("Failed to launch MinoBotto: {}", e.getMessage());
			return "Start fehlgeschlagen: " + e.getMessage();
		}
	}

	public static synchronized String stop() {
		cancelPending();
		if (activeProcess == null) {
			return "MinoBotto läuft aktuell nicht.";
		}
		Process proc = activeProcess;
		activeProcess = null;
		long pid = proc.pid();
		try {
			// Cleanly terminate child processes (node reflex.mjs + any Kinderbots) as well
			proc.descendants().forEach(ProcessHandle::destroy);
			proc.destroy();
			if (!proc.waitFor(3, TimeUnit.SECONDS)) {
				proc.descendants().forEach(ProcessHandle::destroyForcibly);
				proc.destroyForcibly();
			}
			MinoBottoMod.LOGGER.info("Stopped MinoBotto process tree (PID {})", pid);
			return "MinoBotto gestoppt (PID " + pid + ").";
		} catch (InterruptedException e) {
			Thread.currentThread().interrupt();
			proc.destroyForcibly();
			return "MinoBotto beendet.";
		}
	}

	private static void cancelPending() {
		if (pendingStart != null && !pendingStart.isDone()) {
			pendingStart.cancel(false);
		}
		pendingStart = null;
	}

	public static void writeServerJson(MinoBottoConfig cfg, int port, String mcVersion, boolean cheats) {
		Path path = Path.of(cfg.serverJsonPath);
		try {
			Files.createDirectories(path.getParent());
			JsonObject obj = new JsonObject();
			obj.addProperty("host", cfg.botHost);
			obj.addProperty("port", port);
			obj.addProperty("username", cfg.botUsername);
			obj.addProperty("version", mcVersion);
			obj.addProperty("auth", "offline");
			obj.addProperty("cheats", cheats);
			obj.addProperty("maxChildren", cfg.maxChildren);
			obj.addProperty("note", "Auto-configured by MinoBotto Fabric Mod (maxLanPlayers=" + cfg.maxLanPlayers + ").");

			Path tmp = path.resolveSibling(path.getFileName() + ".tmp");
			Files.writeString(tmp, GSON.toJson(obj) + "\n", StandardCharsets.UTF_8);
			Files.move(tmp, path, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
			MinoBottoMod.LOGGER.info("Updated {} with {}:{} (mc={}, cheats={}, maxChildren={})",
				path, cfg.botHost, port, mcVersion, cheats, cfg.maxChildren);
		} catch (IOException e) {
			MinoBottoMod.LOGGER.error("Failed to update {}: {}", path, e.getMessage());
		}
	}
}
