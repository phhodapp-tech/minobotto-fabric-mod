package tech.phhodapp.minobotto.client;

import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.event.lifecycle.v1.ServerLifecycleEvents;
import net.minecraft.client.server.IntegratedServer;
import net.minecraft.world.level.GameType;
import tech.phhodapp.minobotto.MinoBottoConfig;
import tech.phhodapp.minobotto.MinoBottoMod;

public class MinoBottoClient implements ClientModInitializer {
	@Override
	public void onInitializeClient() {
		MinoBottoMod.LOGGER.info("MinoBotto client hooks ready.");

		// Optional: automatically publish singleplayer world to LAN right when it finishes loading
		ServerLifecycleEvents.SERVER_STARTED.register(server -> {
			MinoBottoConfig cfg = MinoBottoConfig.get();
			if (cfg.autoOpenLanOnWorldStart && server instanceof IntegratedServer integrated && !integrated.isPublished()) {
				MinoBottoMod.LOGGER.info("Auto-opening LAN on port {} (cheats={})...", cfg.defaultLanPort, cfg.allowCheats);
				integrated.publishServer(GameType.SURVIVAL, cfg.allowCheats, cfg.defaultLanPort);
			}
		});
	}
}
