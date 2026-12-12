package tech.phhodapp.minobotto;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import net.fabricmc.loader.api.FabricLoader;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

public final class MinoBottoConfig {
	private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
	private static final Path CONFIG_PATH = FabricLoader.getInstance().getConfigDir().resolve("minobotto.json");
	private static MinoBottoConfig instance;

	public boolean autoStartOnLanOpen = true;
	public boolean autoOpenLanOnWorldStart = false;
	public int defaultLanPort = 12345;
	public int maxLanPlayers = 24;
	public boolean allowCheats = true;
	public int maxChildren = 10;
	public String playScriptPath = defaultHermesPath("scripts/play.sh");
	public String serverJsonPath = defaultHermesPath("minecraft/server.json");
	public String botHost = "127.0.0.1";
	public String botUsername = "MinoBotto";
	public int startupDelayMs = 2000;

	private static String defaultHermesPath(String relative) {
		String home = System.getProperty("user.home", "/home/phil");
		return Path.of(home, ".hermes", "profiles", "minobotto", relative).toString();
	}

	public static synchronized MinoBottoConfig get() {
		if (instance == null) {
			instance = load();
		}
		return instance;
	}

	public static synchronized MinoBottoConfig reload() {
		instance = load();
		return instance;
	}

	private static MinoBottoConfig load() {
		MinoBottoConfig cfg = new MinoBottoConfig();
		if (Files.exists(CONFIG_PATH)) {
			try {
				String json = Files.readString(CONFIG_PATH, StandardCharsets.UTF_8);
				MinoBottoConfig loaded = GSON.fromJson(json, MinoBottoConfig.class);
				if (loaded != null) {
					cfg = loaded;
				}
			} catch (Exception e) {
				MinoBottoMod.LOGGER.warn("Failed to read {}, using defaults: {}", CONFIG_PATH, e.getMessage());
			}
		}
		cfg.maxLanPlayers = Math.max(2, Math.min(100, cfg.maxLanPlayers));
		cfg.maxChildren = Math.max(0, Math.min(30, cfg.maxChildren));
		cfg.startupDelayMs = Math.max(0, Math.min(15000, cfg.startupDelayMs));
		cfg.save();
		return cfg;
	}

	public synchronized void save() {
		try {
			Files.createDirectories(CONFIG_PATH.getParent());
			Files.writeString(CONFIG_PATH, GSON.toJson(this) + "\n", StandardCharsets.UTF_8);
		} catch (IOException e) {
			MinoBottoMod.LOGGER.error("Failed to write {}: {}", CONFIG_PATH, e.getMessage());
		}
	}
}
