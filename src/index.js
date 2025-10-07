import { Client, GatewayIntentBits, Partials, Collection, REST, Routes } from 'discord.js';
import { VoiceConnection } from '@discordjs/voice';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { logger } from './utils/logger.js';
import database from './database/database.js';
import { ChannelManager } from './managers/ChannelManager.js';
import { MusicManager } from './managers/MusicManager.js';
import { PermissionManager } from './managers/PermissionManager.js';
import cron from 'node-cron';

// Load environment variables
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

class DiscordMusicBot {
    constructor() {
        // Create Discord client with necessary intents
        this.client = new Client({
            intents: [
                GatewayIntentBits.Guilds,
                GatewayIntentBits.GuildMessages,
                GatewayIntentBits.MessageContent,
                GatewayIntentBits.GuildVoiceStates,
                GatewayIntentBits.GuildMembers
            ],
            partials: [
                Partials.Channel,
                Partials.Message,
                Partials.User,
                Partials.GuildMember
            ]
        });

        // Initialize collections for commands and managers
        this.client.commands = new Collection();
        this.client.voiceConnections = new Collection();
        
        // Initialize managers
        this.channelManager = new ChannelManager(this.client);
        this.musicManager = new MusicManager(this.client);
        this.permissionManager = new PermissionManager(this.client);
        
        // Make managers available to commands
        this.client.channelManager = this.channelManager;
        this.client.musicManager = this.musicManager;
        this.client.permissionManager = this.permissionManager;
        
        // Bot startup time
        this.startTime = Date.now();
        
        // Track if bot is ready
        this.isReady = false;
    }

    async initialize() {
        try {
            logger.info('Initializing Discord Music Bot...');
            
            // Connect to database
            await database.connect();
            logger.info('Database connection established');
            
            // Load commands
            await this.loadCommands();
            logger.info('Commands loaded successfully');
            
            // Load events
            await this.loadEvents();
            logger.info('Event listeners registered');
            
            // Setup scheduled tasks
            this.setupScheduledTasks();
            logger.info('Scheduled tasks configured');
            
            // Login to Discord
            await this.client.login(process.env.DISCORD_TOKEN);
            
        } catch (error) {
            logger.error('Failed to initialize bot:', error);
            throw error;
        }
    }

    async loadCommands() {
        const commandsPath = path.join(__dirname, 'commands');
        const commandFiles = fs.readdirSync(commandsPath)
            .filter(file => file.endsWith('.js'));

        for (const file of commandFiles) {
            const filePath = path.join(commandsPath, file);
            try {
                const { default: command } = await import(filePath);
                
                if ('data' in command && 'execute' in command) {
                    this.client.commands.set(command.data.name, command);
                    logger.debug(`Loaded command: ${command.data.name}`);
                } else {
                    logger.warn(`Command ${file} is missing required properties`);
                }
            } catch (error) {
                logger.error(`Error loading command ${file}:`, error);
            }
        }
    }

    async loadEvents() {
        const eventsPath = path.join(__dirname, 'events');
        const eventFiles = fs.readdirSync(eventsPath)
            .filter(file => file.endsWith('.js'));

        for (const file of eventFiles) {
            const filePath = path.join(eventsPath, file);
            try {
                const { default: event } = await import(filePath);
                
                if (event.once) {
                    this.client.once(event.name, (...args) => event.execute(...args));
                } else {
                    this.client.on(event.name, (...args) => event.execute(...args));
                }
                
                logger.debug(`Loaded event: ${event.name}`);
            } catch (error) {
                logger.error(`Error loading event ${file}:`, error);
            }
        }
    }

    setupScheduledTasks() {
        // Clean up expired channels every 5 minutes
        cron.schedule('*/5 * * * *', async () => {
            try {
                await this.channelManager.cleanupExpiredChannels();
            } catch (error) {
                logger.error('Error in scheduled channel cleanup:', error);
            }
        });

        // Update bot statistics every hour
        cron.schedule('0 * * * *', async () => {
            try {
                await this.updateBotStatistics();
            } catch (error) {
                logger.error('Error updating bot statistics:', error);
            }
        });

        // Clean up old logs and metrics every day at 2 AM
        cron.schedule('0 2 * * *', async () => {
            try {
                await this.cleanupOldData();
            } catch (error) {
                logger.error('Error cleaning up old data:', error);
            }
        });

        logger.info('Scheduled tasks configured');
    }

    async updateBotStatistics() {
        try {
            const stats = {
                guilds: this.client.guilds.cache.size,
                users: this.client.users.cache.size,
                channels: this.client.channels.cache.size,
                voiceConnections: this.client.voiceConnections.size,
                uptime: Date.now() - this.startTime,
                memoryUsage: process.memoryUsage()
            };

            // Record metrics in database
            await database.recordMetric('bot_guilds', stats.guilds);
            await database.recordMetric('bot_users', stats.users);
            await database.recordMetric('bot_voice_connections', stats.voiceConnections);
            await database.recordMetric('bot_memory_used', stats.memoryUsage.used);
            
            logger.info('Bot statistics updated', stats);
        } catch (error) {
            logger.error('Error updating bot statistics:', error);
        }
    }

    async cleanupOldData() {
        try {
            // Clean up old activity logs (older than 30 days)
            await database.query(
                'DELETE FROM activity_logs WHERE timestamp < $1',
                [new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)]
            );

            // Clean up old performance metrics (older than 7 days)
            await database.query(
                'DELETE FROM performance_metrics WHERE timestamp < $1',
                [new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)]
            );

            // Clean up old error logs (older than 14 days)
            await database.query(
                'DELETE FROM error_logs WHERE timestamp < $1',
                [new Date(Date.now() - 14 * 24 * 60 * 60 * 1000)]
            );

            logger.info('Old data cleanup completed');
        } catch (error) {
            logger.error('Error during data cleanup:', error);
        }
    }

    async registerSlashCommands() {
        try {
            const commands = [];
            
            this.client.commands.forEach(command => {
                if (command.data) {
                    commands.push(command.data.toJSON());
                }
            });

            const rest = new REST().setToken(process.env.DISCORD_TOKEN);
            
            logger.info('Started refreshing application (/) commands.');
            
            await rest.put(
                Routes.applicationCommands(process.env.DISCORD_CLIENT_ID),
                { body: commands }
            );
            
            logger.info('Successfully reloaded application (/) commands.');
        } catch (error) {
            logger.error('Error registering slash commands:', error);
        }
    }

    async shutdown() {
        try {
            logger.info('Shutting down bot...');
            
            // Stop all voice connections
            this.client.voiceConnections.forEach(connection => {
                if (connection.state.status !== 'destroyed') {
                    connection.destroy();
                }
            });
            
            // Disconnect from Discord
            this.client.destroy();
            
            // Close database connections
            await database.disconnect();
            
            logger.info('Bot shutdown completed');
        } catch (error) {
            logger.error('Error during shutdown:', error);
        } finally {
            process.exit(0);
        }
    }

    // Getter for bot status
    get status() {
        return {
            ready: this.isReady,
            uptime: Date.now() - this.startTime,
            guilds: this.client.guilds.cache.size,
            users: this.client.users.cache.size,
            voiceConnections: this.client.voiceConnections.size,
            memoryUsage: process.memoryUsage()
        };
    }
}

// Create bot instance
const bot = new DiscordMusicBot();

// Handle shutdown signals
process.on('SIGINT', () => {
    logger.info('Received SIGINT signal, shutting down gracefully...');
    bot.shutdown();
});

process.on('SIGTERM', () => {
    logger.info('Received SIGTERM signal, shutting down gracefully...');
    bot.shutdown();
});

// Initialize and start the bot
bot.initialize().catch(error => {
    logger.error('Failed to start bot:', error);
    process.exit(1);
});

// Export for testing or external access
export default bot;
