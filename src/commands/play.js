import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { PersonalChannel, User } from '../database/models.js';
import { logger } from '../utils/logger.js';

export default {
    data: new SlashCommandBuilder()
        .setName('play')
        .setDescription('Add a song to your personal music channel queue')
        .addStringOption(option =>
            option.setName('song')
                .setDescription('Song name, artist, URL, or search query')
                .setRequired(true)
        ),
    
    aliases: ['p'],
    cooldown: 3,
    permissions: [],

    async execute(interaction, args) {
        let query;
        let member;
        let replyFunction;

        if (interaction.isCommand?.()) {
            query = interaction.options.getString('song');
            member = interaction.member;
            replyFunction = (content) => interaction.reply(content);
        } else {
            const message = interaction;
            query = args?.join(' ') || null;
            member = message.member;
            replyFunction = (content) => message.reply({
                ...content,
                allowedMentions: { repliedUser: false }
            });
        }

        if (!query) {
            return replyFunction({
                content: '❌ Please provide a song name, artist, or URL to play.',
                ephemeral: true
            });
        }

        // Check if user is in a voice channel
        if (!member.voice.channel) {
            return replyFunction({
                content: '❌ You must be in a voice channel to use music commands. Use `!pplay` to create your personal music channel.',
                ephemeral: true
            });
        }

        try {
            // Check if user is in a personal channel
            const personalChannel = await PersonalChannel.findByDiscordId(member.voice.channel.id);
            
            if (!personalChannel) {
                return replyFunction({
                    content: '❌ You must be in a personal music channel to use this command. Use `!pplay` to create one.',
                    ephemeral: true
                });
            }

            // Check if user owns the channel or has permission to add songs
            if (personalChannel.owner_id !== member.user.id) {
                // Check if channel owner allows others to add songs (future feature)
                // For now, only channel owner can add songs
                return replyFunction({
                    content: '❌ Only the channel owner can add songs to this personal music channel.',
                    ephemeral: true
                });
            }

            // Update user in database
            await User.upsert({
                id: member.user.id,
                username: member.user.username,
                discriminator: member.user.discriminator,
                globalName: member.user.globalName,
                displayName: member.displayName,
                avatarHash: member.user.avatar
            });

            // Update channel activity
            await PersonalChannel.updateActivity(personalChannel.id);

            // Add to queue using MusicManager
            const result = await member.client.musicManager.addToQueue(
                personalChannel.id,
                member.user.id,
                query
            );

            if (result.success) {
                const embed = new EmbedBuilder()
                    .setColor(0x00ff00)
                    .setTitle('🎵 Added to Queue')
                    .setDescription(result.message)
                    .addFields({
                        name: '👤 Requested by',
                        value: member.displayName || member.user.username,
                        inline: true
                    })
                    .setTimestamp();

                await replyFunction({
                    embeds: [embed]
                });

                // Log successful command
                logger.logCommand('play', member.user.id, member.guild.id, true);

            } else {
                const embed = new EmbedBuilder()
                    .setColor(0xff0000)
                    .setTitle('❌ Failed to Add Song')
                    .setDescription(result.message)
                    .setTimestamp();

                await replyFunction({
                    embeds: [embed]
                });

                logger.logCommand('play', member.user.id, member.guild.id, false, new Error(result.message));
            }

        } catch (error) {
            logger.error('Error in play command:', error);

            const errorEmbed = new EmbedBuilder()
                .setColor(0xff0000)
                .setTitle('❌ Command Error')
                .setDescription('An error occurred while adding the song. Please try again.')
                .setTimestamp();

            await replyFunction({
                embeds: [errorEmbed]
            });

            logger.logCommand('play', member.user.id, member.guild.id, false, error);
        }
    }
};