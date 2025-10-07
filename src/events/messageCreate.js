import { Events } from 'discord.js';
import { logger } from '../utils/logger.js';
import { Guild, User } from '../database/models.js';

export default {
    name: Events.MessageCreate,
    async execute(message) {
        // Ignore bot messages and system messages
        if (message.author.bot || message.system) return;
        
        // Only process messages from guilds (not DMs)
        if (!message.guild) return;

        try {
            // Sync user to database if not exists
            await User.upsert({
                id: message.author.id,
                username: message.author.username,
                discriminator: message.author.discriminator,
                globalName: message.author.globalName,
                displayName: message.member?.displayName,
                avatarHash: message.author.avatar
            });

            // Get guild configuration to determine prefix
            const guildConfig = await Guild.findById(message.guild.id);
            const prefix = guildConfig?.prefix || process.env.BOT_PREFIX || '!';

            // Check if message starts with prefix
            if (!message.content.startsWith(prefix)) return;

            // Parse command and arguments
            const args = message.content.slice(prefix.length).trim().split(/ +/);
            const commandName = args.shift().toLowerCase();

            // Find command
            const command = message.client.commands.get(commandName) || 
                           message.client.commands.find(cmd => cmd.aliases && cmd.aliases.includes(commandName));

            if (!command) return;

            // Check if user has permission to use the command
            if (command.permissions) {
                const hasPermission = await message.client.permissionManager.checkPermissions(
                    message.member, 
                    command.permissions
                );
                
                if (!hasPermission) {
                    return message.reply({
                        content: '❌ You do not have permission to use this command.',
                        allowedMentions: { repliedUser: false }
                    });
                }
            }

            // Check cooldowns
            if (command.cooldown) {
                const cooldownKey = `cooldown:${commandName}:${message.author.id}`;
                const cooldownTime = await message.client.redis?.get(cooldownKey);
                
                if (cooldownTime) {
                    const remainingTime = Math.ceil((parseInt(cooldownTime) - Date.now()) / 1000);
                    if (remainingTime > 0) {
                        return message.reply({
                            content: `⏱️ Please wait ${remainingTime} seconds before using this command again.`,
                            allowedMentions: { repliedUser: false }
                        });
                    }
                }
                
                // Set cooldown
                const cooldownExpiry = Date.now() + (command.cooldown * 1000);
                await message.client.redis?.setEx(cooldownKey, command.cooldown, cooldownExpiry.toString());
            }

            // Execute command with error handling
            const startTime = Date.now();
            
            try {
                await command.execute(message, args);
                
                const executionTime = Date.now() - startTime;
                
                // Log successful command execution
                logger.logCommand(
                    commandName, 
                    message.author.id, 
                    message.guild.id, 
                    true
                );
                
                // Record performance metric
                logger.logPerformance(`command_${commandName}`, executionTime, {
                    userId: message.author.id,
                    guildId: message.guild.id,
                    channelId: message.channel.id
                });
                
            } catch (error) {
                logger.logCommand(
                    commandName, 
                    message.author.id, 
                    message.guild.id, 
                    false, 
                    error
                );
                
                // Send error message to user
                const errorMessage = process.env.NODE_ENV === 'production' 
                    ? '❌ An error occurred while executing this command. Please try again later.'
                    : `❌ Command error: ${error.message}`;
                
                try {
                    await message.reply({
                        content: errorMessage,
                        allowedMentions: { repliedUser: false }
                    });
                } catch (replyError) {
                    logger.error('Failed to send error message:', replyError);
                }
            }
            
        } catch (error) {
            logger.error('Error in messageCreate event:', error);
        }
    }
};
