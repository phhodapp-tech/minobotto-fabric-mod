package tech.phhodapp.minobotto.client.mixin;

import net.minecraft.client.server.IntegratedServer;
import net.minecraft.network.chat.Component;
import net.minecraft.world.level.GameType;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import tech.phhodapp.minobotto.BotProcessManager;
import tech.phhodapp.minobotto.MinoBottoConfig;
import tech.phhodapp.minobotto.MinoBottoMod;

/**
 * 1. Lifts Minecraft 1.21.11's hardcoded vanilla 8-player cap in IntegratedServer.getMaxPlayers()
 *    dynamically to MinoBottoConfig.maxLanPlayers (default 24).
 * 2. Automatically updates MinoBotto's server.json with the active LAN port and launches play.sh
 *    when the player opens their world to LAN.
 */
@Mixin(IntegratedServer.class)
public class IntegratedServerMixin {
	@Inject(method = "getMaxPlayers", at = @At("HEAD"), cancellable = true)
	private void minobotto$liftLanPlayerCap(CallbackInfoReturnable<Integer> cir) {
		cir.setReturnValue(MinoBottoConfig.get().maxLanPlayers);
	}

	@Inject(method = "publishServer", at = @At("RETURN"))
	private void minobotto$onPublishLan(GameType gameMode, boolean cheats, int port, CallbackInfoReturnable<Boolean> cir) {
		if (!Boolean.TRUE.equals(cir.getReturnValue())) {
			return;
		}
		MinoBottoConfig cfg = MinoBottoConfig.get();
		if (!cfg.autoStartOnLanOpen) {
			return;
		}
		IntegratedServer self = (IntegratedServer) (Object) this;
		int livePort = self.getPort() > 0 ? self.getPort() : port;
		MinoBottoMod.LOGGER.info("LAN opened on port {} (maxPlayers={}) — auto-starting MinoBotto!", livePort, self.getMaxPlayers());

		BotProcessManager.scheduleStart(livePort, self.getServerVersion(), cheats);

		self.getPlayerList().broadcastSystemMessage(
			Component.literal("[MinoBotto] LAN offen auf Port " + livePort
				+ " (max. " + self.getMaxPlayers() + " Spieler) — MinoBotto startet automatisch!"),
			false
		);
	}
}
