import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { logger } from '../utils/logger.js';

export default {
    data: new SlashCommandBuilder()
        .setName('pplay')
        .setDescription('Create your personal music channel and start playing a song')
        .addStringOption(option =>
            option.setName('query')
                .setDescription('Song name, artist, or URL to play')
                .setRequired(false)
        ),
    
    // Command aliases for prefix commands
    aliases: ['pp', 'personalplay', 'mychannel'],
    
    // Cooldown in seconds
    cooldown: 5,
    
    // Permissions required (none for basic users)
    permissions: [],

    async execute(interaction, args) {
        // Handle both slash commands and prefix commands
        let query;
        let member;
        let replyFunction;

        if (interaction.isCommand?.()) {
            // Slash command
            query = interaction.options.getString('query');
            member = interaction.member;
            replyFunction = (content) => interaction.reply(content);
        } else {
            // Prefix command (interaction is actually message)
            const message = interaction;
            query = args?.join(' ') || null;
            member = message.member;
            replyFunction = (content) => message.reply({
                ...content,
                allowedMentions: { repliedUser: false }
            });
        }

        // Validate that user is in a guild
        if (!member || !member.guild) {
            return replyFunction({
                content: '❌ This command can only be used in a server.',
                ephemeral: true
            });
        }

        // Check if user is already in a voice channel
        const userVoiceChannel = member.voice.channel;
        
        try {
            // Show initial "creating channel" message
            const initialEmbed = new EmbedBuilder()
                .setColor(0xffff00)
                .setTitle('🎵 Creating Your Personal Music Channel...')
                .setDescription('Please wait while I set up your personal music space!')
                .setTimestamp();

            await replyFunction({
                embeds: [initialEmbed],
                ephemeral: false
            });

            // Create the personal channel
            const result = await member.client.channelManager.createPersonalChannel(member, query);

            if (!result.success) {
                // Channel creation failed
                const errorEmbed = new EmbedBuilder()
                    .setColor(0xff0000)
                    .setTitle('❌ Channel Creation Failed')
                    .setDescription(result.message)
                    .setTimestamp();

                // If user has existing channels, show them
                if (result.existingChannels && result.existingChannels.length > 0) {
                    const channelList = result.existingChannels.map(ch => 
                        `• <#${ch.id}> - ${ch.name}`
                    ).join('\\n');
                    
                    errorEmbed.addFields({
                        name: '🎵 Your Existing Channels',
                        value: channelList,
                        inline: false
                    });
                }

                return replyFunction({
                    embeds: [errorEmbed]
                });
            }

            // Channel creation successful
            const successEmbed = new EmbedBuilder()
                .setColor(0x00ff00)
                .setTitle('🎵 Personal Music Channel Created!')
                .setDescription(result.message)
                .addFields(
                    {
                        name: '🔊 Voice Channel',
                        value: `<#${result.voiceChannel.id}>`,
                        inline: true
                    },
                    {
                        name: '💬 Control Channel',
                        value: `<#${result.textChannel.id}>`,
                        inline: true
                    },
                    {
                        name: '🎮 Quick Actions',
                        value: [
                            '• Join the voice channel to start listening',
                            '• Use the control channel for music commands',
                            '• Channel will auto-delete after 15 minutes of inactivity'
                        ].join('\\n'),
                        inline: false
                    }
                )
                .setFooter({
                    text: `Requested by ${member.user.tag}`,
                    iconURL: member.user.displayAvatarURL()
                })
                .setTimestamp();

            // Add song info if query was provided and successfully added
            if (query && result.queueResult) {
                const queueInfo = result.queueResult;
                if (queueInfo.success && queueInfo.queueItem) {
                    successEmbed.addFields({
                        name: '🎶 Song Added to Queue',
                        value: `🎵 **Added:** ${queueInfo.queueItem.title}\n🎤 **Artist:** ${queueInfo.queueItem.artist || 'Unknown'}\n🎮 **Status:** Ready to play when you join the voice channel!\n📝 **Use:** \`!queue\` to see your playlist`,
                        inline: false
                    });
                } else {
                    successEmbed.addFields({
                        name: '🎶 Song Processing',
                        value: `🔍 **Searching for:** \`${query}\`\n⚠️ **Status:** Processing... join the voice channel to start listening!`,
                        inline: false
                    });
                }
            }

            await replyFunction({
                embeds: [successEmbed]
            });

            // If user was already in a voice channel, try to move them
            if (userVoiceChannel && result.voiceChannel) {
                try {
                    // Check if the user has permission to be moved
                    if (member.voice.channel && member.voice.channel.id !== result.voiceChannel.id) {
                        // Send invitation to join the new channel instead of forcing move
                        const inviteEmbed = new EmbedBuilder()
                            .setColor(0x0099ff)
                            .setTitle('🎵 Join Your New Music Channel')
                            .setDescription(`I noticed you're in <#${userVoiceChannel.id}>. Would you like to join your new personal music channel?`)
                            .addFields({
                                name: '🔗 Quick Join',
                                value: `Click [here](${result.voiceChannel.url}) to join <#${result.voiceChannel.id}>`,
                                inline: false
                            });

                        setTimeout(async () => {
                            try {
                                await member.client.channels.cache.get(result.textChannel.id)?.send({
                                    content: `${member}`,
                                    embeds: [inviteEmbed]
                                });
                            } catch (error) {
                                logger.warn('Failed to send invite message:', error);
                            }
                        }, 2000);
                    }
                } catch (error) {
                    logger.warn('Failed to handle user voice state:', error);
                }
            }

            // Log successful command execution
            logger.logCommand('pplay', member.user.id, member.guild.id, true);

        } catch (error) {
            logger.error('Error in pplay command:', error);
            
            const errorEmbed = new EmbedBuilder()
                .setColor(0xff0000)
                .setTitle('❌ An Error Occurred')
                .setDescription('Sorry, I encountered an error while creating your channel. Please try again in a moment.')
                .addFields({
                    name: '🔧 If this continues to happen',
                    value: [
                        '• Check that I have the necessary permissions',
                        '• Make sure the server isn\\'t at the channel limit',
                        '• Contact a server administrator for help'
                    ].join('\\n'),
                    inline: false
                })
                .setTimestamp();

            try {
                await replyFunction({
                    embeds: [errorEmbed]
                });
            } catch (replyError) {
                logger.error('Failed to send error message:', replyError);
            }

            // Log failed command execution
            logger.logCommand('pplay', member.user.id, member.guild.id, false, error);
        }
    }
};