import { Events, ActivityType } from 'discord.js';
import { logger } from '../utils/logger.js';
import { Guild, User } from '../database/models.js';

export default {
    name: Events.ClientReady,
    once: true,
    async execute(client) {
        try {
            logger.info(`Bot is ready! Logged in as ${client.user.tag}`);
            logger.info(`Serving ${client.guilds.cache.size} guilds with ${client.users.cache.size} users`);

            // Set bot activity status
            client.user.setActivity('🎵 Personal music channels | !pplay', {
                type: ActivityType.Listening
            });

            // Sync all guilds with database
            await syncGuildsWithDatabase(client);

            // Register slash commands
            await client.registerSlashCommands?.();

            // Mark bot as ready
            if (client.isReady !== undefined) {
                client.isReady = true;
            }

            logger.info('Bot initialization completed successfully');

        } catch (error) {
            logger.error('Error in ready event:', error);
        }
    }
};

async function syncGuildsWithDatabase(client) {
    try {
        logger.info('Syncing guilds with database...');
        
        let synced = 0;
        let errors = 0;

        // Iterate through all guilds the bot is in
        for (const [guildId, guild] of client.guilds.cache) {
            try {
                // Upsert guild information
                await Guild.upsert({
                    id: guildId,
                    name: guild.name,
                    prefix: '!', // Default prefix
                    defaultCategoryId: null
                });

                synced++;
                logger.debug(`Synced guild: ${guild.name} (${guildId})`);

                // Also sync guild owner to users table
                if (guild.ownerId) {
                    try {
                        const owner = await guild.fetchOwner();
                        if (owner) {
                            await User.upsert({
                                id: owner.id,
                                username: owner.user.username,
                                discriminator: owner.user.discriminator,
                                globalName: owner.user.globalName,
                                displayName: owner.displayName,
                                avatarHash: owner.user.avatar
                            });
                        }
                    } catch (ownerError) {
                        logger.warn(`Could not sync owner for guild ${guild.name}:`, ownerError.message);
                    }
                }

            } catch (error) {
                logger.error(`Error syncing guild ${guild.name} (${guildId}):`, error);
                errors++;
            }
        }

        logger.info(`Guild sync completed: ${synced} synced, ${errors} errors`);

    } catch (error) {
        logger.error('Error syncing guilds with database:', error);
    }
}