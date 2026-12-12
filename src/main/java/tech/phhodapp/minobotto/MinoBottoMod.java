package tech.phhodapp.minobotto;

import com.mojang.brigadier.arguments.IntegerArgumentType;
import net.fabricmc.api.ModInitializer;
import net.fabricmc.fabric.api.command.v2.CommandRegistrationCallback;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerLifecycleEvents;
import net.minecraft.commands.Commands;
import net.minecraft.network.chat.Component;
import net.minecraft.server.MinecraftServer;
import net.minecraft.world.level.GameType;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public class MinoBottoMod implements ModInitializer {
	public static final String MOD_ID = "minobotto";
	public static final Logger LOGGER = LoggerFactory.getLogger(MOD_ID);

	@Override
	public void onInitialize() {
		MinoBottoConfig cfg = MinoBottoConfig.get();
		LOGGER.info("MinoBotto Auto-Start initialized (maxLanPlayers={}, autoStart={}, script={})",
			cfg.maxLanPlayers, cfg.autoStartOnLanOpen, cfg.playScriptPath);

		// Stop MinoBotto cleanly whenever the world closes
		ServerLifecycleEvents.SERVER_STOPPING.register(server -> {
			if (BotProcessManager.isRunning()) {
				LOGGER.info("World stopping — shutting down MinoBotto...");
				BotProcessManager.stop();
			}
		});

		// Register /minobotto commands
		CommandRegistrationCallback.EVENT.register((dispatcher, registryAccess, environment) -> {
			dispatcher.register(Commands.literal("minobotto")
				.then(Commands.literal("start").executes(ctx -> {
					MinecraftServer server = ctx.getSource().getServer();
					MinoBottoConfig c = MinoBottoConfig.get();
					int port = server.getPort();
					if (port <= 0) {
						boolean opened = server.publishServer(GameType.SURVIVAL, c.allowCheats, c.defaultLanPort);
						if (!opened) {
							ctx.getSource().sendFailure(Component.literal("[MinoBotto] LAN-Welt konnte nicht geöffnet werden."));
							return 0;
						}
						port = server.getPort() > 0 ? server.getPort() : c.defaultLanPort;
					}
					BotProcessManager.writeServerJson(c, port, server.getServerVersion(), c.allowCheats);
					String msg = BotProcessManager.startNow(port);
					ctx.getSource().sendSuccess(() -> Component.literal("[MinoBotto] " + msg), false);
					return 1;
				}))
				.then(Commands.literal("stop").executes(ctx -> {
					String msg = BotProcessManager.stop();
					ctx.getSource().sendSuccess(() -> Component.literal("[MinoBotto] " + msg), false);
					return 1;
				}))
				.then(Commands.literal("restart").executes(ctx -> {
					MinecraftServer server = ctx.getSource().getServer();
					MinoBottoConfig c = MinoBottoConfig.get();
					BotProcessManager.stop();
					int port = server.getPort() > 0 ? server.getPort() : c.defaultLanPort;
					BotProcessManager.writeServerJson(c, port, server.getServerVersion(), c.allowCheats);
					String msg = BotProcessManager.startNow(port);
					ctx.getSource().sendSuccess(() -> Component.literal("[MinoBotto] Neustart: " + msg), false);
					return 1;
				}))
				.then(Commands.literal("status").executes(ctx -> {
					MinecraftServer server = ctx.getSource().getServer();
					MinoBottoConfig c = MinoBottoConfig.get();
					String status = BotProcessManager.isRunning()
						? "LÄUFT (PID " + BotProcessManager.activePid() + ", Port " + BotProcessManager.activePort() + ")"
						: "GESTOPPT";
					int curMax = server.getMaxPlayers();
					ctx.getSource().sendSuccess(() -> Component.literal(
						"[MinoBotto] Status: " + status
							+ " | Max-Spieler: " + curMax + " (Config: " + c.maxLanPlayers + ")"
							+ " | Auto-Start: " + (c.autoStartOnLanOpen ? "AN" : "AUS")
					), false);
					return 1;
				}))
				.then(Commands.literal("maxplayers")
					.then(Commands.argument("count", IntegerArgumentType.integer(2, 100)).executes(ctx -> {
						int count = IntegerArgumentType.getInteger(ctx, "count");
						MinoBottoConfig c = MinoBottoConfig.get();
						c.maxLanPlayers = count;
						c.save();
						ctx.getSource().sendSuccess(() -> Component.literal(
							"[MinoBotto] maxLanPlayers auf " + count + " gespeichert und sofort aktiv!"
						), false);
						return 1;
					})))
				.then(Commands.literal("reload").executes(ctx -> {
					MinoBottoConfig c = MinoBottoConfig.reload();
					ctx.getSource().sendSuccess(() -> Component.literal(
						"[MinoBotto] Config neu geladen (maxLanPlayers=" + c.maxLanPlayers
							+ ", autoStart=" + c.autoStartOnLanOpen + ")."
					), false);
					return 1;
				}))
			);
		});
	}
}
