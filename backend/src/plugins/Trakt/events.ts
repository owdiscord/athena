import { GuildPluginData } from "vety";
import { TraktPluginType } from "./types.js";
import { SavedMessage } from "../../data/entities/SavedMessage.js";
import { resolveMember, Snowflake } from "../../utils.js";
import { redis } from "../../data/redis.js";

export async function trakMessageCreate(
  pluginData: GuildPluginData<TraktPluginType>,
  msg: SavedMessage,
) {
  if (msg.is_bot) return;
  if (!msg.data.content) return;

  const member = await resolveMember(
    pluginData.client,
    pluginData.guild,
    msg.user_id,
  );
  if (!member) return;

  const channel = pluginData.guild.channels.cache.get(
    msg.channel_id as Snowflake,
  );
  if (!channel?.isTextBased()) return;

  const config = pluginData.config.get();
  const now = Date.now();
  const earliestTs = now - 1000 * config.message_cooldown;

  if (pluginData.state.cooldowns[member.id] >= earliestTs) {
    return;
  }
  pluginData.state.cooldowns[member.id] = now;
  pluginData.state.trakt.tickUserScore(
    member.id,
    config.message_score_threshold + 10,
  );
}

export async function trakVoiceJoin(
  pluginData: GuildPluginData<TraktPluginType>,
  snowflake: string,
) {
  const key = `trakt_voice_session:${pluginData.guild.id}:${snowflake}`;
  redis.set(key, Date.now().toString());
}

export async function trakVoiceLeave(
  pluginData: GuildPluginData<TraktPluginType>,
  snowflake: string,
) {
  const key = `trakt_voice_session:${pluginData.guild.id}:${snowflake}`;
  const startTime = await redis.get(key);

  if (startTime) {
    const startDate = parseInt(startTime, 10);

    const durationSeconds = Math.floor((Date.now() - startDate) / 1000);
    if (durationSeconds > 0) {
      await pluginData.state.trakt
        .createVoiceSession(snowflake, new Date(startDate), durationSeconds)
        .catch((err) => {
          console.error("Failed to create voice session", err);
        });
    }

    await redis.del(key);
  }
}
