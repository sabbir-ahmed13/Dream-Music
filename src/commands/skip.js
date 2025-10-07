import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { PersonalChannel } from '../database/models.js';
import { logger } from '../utils/logger.js';

export default {
    data: new SlashCommandBuilder()
        .setName('skip')
        .setDescription('Skip the current song in your personal music channel'),
    
    aliases: ['s', 'next'],
    cooldown: 2,
    permissions: [],

    async execute(interaction, args) {
        let member;
        let replyFunction;

        if (interaction.isCommand?.()) {
            member = interaction.member;
            replyFunction = (content) => interaction.reply(content);
        } else {
            const message = interaction;
            member = message.member;
            replyFunction = (content) => message.reply({
                ...content,
                allowedMentions: { repliedUser: false }
            });
        }

        // Check if user is in a voice channel
        if (!member.voice.channel) {
            return replyFunction({
                content: '❌ You must be in a voice channel to use music commands.',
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

            // Check if user owns the channel
            if (personalChannel.owner_id !== member.user.id) {
                return replyFunction({
                    content: '❌ Only the channel owner can control playback in this personal music channel.',
                    ephemeral: true
                });
            }

            // Update channel activity
            await PersonalChannel.updateActivity(personalChannel.id);

            // Skip song using MusicManager
            const result = await member.client.musicManager.skipSong(personalChannel.id);

            if (result.success) {
                const embed = new EmbedBuilder()
                    .setColor(0x00ff00)
                    .setTitle('⏭️ Song Skipped')
                    .setDescription(result.message)
                    .addFields({
                        name: '👤 Skipped by',
                        value: member.displayName || member.user.username,
                        inline: true
                    })
                    .setTimestamp();

                await replyFunction({
                    embeds: [embed]
                });

                logger.logCommand('skip', member.user.id, member.guild.id, true);

            } else {
                const embed = new EmbedBuilder()
                    .setColor(0xff0000)
                    .setTitle('❌ Skip Failed')
                    .setDescription(result.message)
                    .setTimestamp();

                await replyFunction({
                    embeds: [embed]
                });

                logger.logCommand('skip', member.user.id, member.guild.id, false, new Error(result.message));
            }

        } catch (error) {
            logger.error('Error in skip command:', error);

            const errorEmbed = new EmbedBuilder()
                .setColor(0xff0000)
                .setTitle('❌ Command Error')
                .setDescription('An error occurred while skipping the song. Please try again.')
                .setTimestamp();

            await replyFunction({
                embeds: [errorEmbed]
            });

            logger.logCommand('skip', member.user.id, member.guild.id, false, error);
        }
    }
};