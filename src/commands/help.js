import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { logger } from '../utils/logger.js';

export default {
    data: new SlashCommandBuilder()
        .setName('help')
        .setDescription('Show all available commands and how to use the music bot')
        .addStringOption(option =>
            option.setName('command')
                .setDescription('Get detailed help for a specific command')
                .setRequired(false)
                .addChoices(
                    { name: 'pplay', value: 'pplay' },
                    { name: 'play', value: 'play' },
                    { name: 'skip', value: 'skip' },
                    { name: 'pause', value: 'pause' },
                    { name: 'queue', value: 'queue' },
                    { name: 'volume', value: 'volume' },
                    { name: 'loop', value: 'loop' },
                    { name: 'shuffle', value: 'shuffle' },
                    { name: 'nowplaying', value: 'nowplaying' },
                    { name: 'panel', value: 'panel' }
                )
        ),
    
    aliases: ['h', 'commands', 'cmd'],
    cooldown: 5,
    permissions: [],

    async execute(interaction, args) {
        let member;
        let replyFunction;
        let specificCommand;

        if (interaction.isCommand?.()) {
            member = interaction.member;
            specificCommand = interaction.options.getString('command');
            replyFunction = (content) => interaction.reply(content);
        } else {
            const message = interaction;
            member = message.member;
            specificCommand = args?.[0]?.toLowerCase();
            replyFunction = (content) => message.reply({
                ...content,
                allowedMentions: { repliedUser: false }
            });
        }

        try {
            // If specific command requested
            if (specificCommand) {
                const commandHelp = this.getCommandHelp(specificCommand);
                if (commandHelp) {
                    await replyFunction({
                        embeds: [commandHelp]
                    });
                } else {
                    await replyFunction({
                        content: `❌ Command \`${specificCommand}\` not found. Use \`!help\` to see all commands.`,
                        ephemeral: true
                    });
                }
                return;
            }

            // General help embed
            const helpEmbed = new EmbedBuilder()
                .setColor(0x0099ff)
                .setTitle('🎵 Discord Music Bot - Command Help')
                .setDescription('Create unlimited personal music channels and enjoy your favorite songs!')
                .addFields(
                    {
                        name: '🎯 **Getting Started**',
                        value: [
                            '`!pplay` - Create your personal music channel instantly',
                            '`!pplay <song>` - Create channel and add a song',
                            '`!help <command>` - Get detailed help for any command'
                        ].join('\n'),
                        inline: false
                    },
                    {
                        name: '🎮 **Music Commands**',
                        value: [
                            '`!play <song>` - Add song to your queue',
                            '`!skip` - Skip current song',
                            '`!pause` - Pause/resume playback',
                            '`!queue [page]` - View your music queue',
                            '`!volume [1-100]` - Adjust volume',
                            '`!loop [off/song/queue]` - Toggle loop modes',
                            '`!shuffle` - Randomize queue order',
                            '`!nowplaying` - Show current song info'
                        ].join('\n'),
                        inline: false
                    },
                    {
                        name: '⚙️ **Admin Commands**',
                        value: [
                            '`!panel` - Open server configuration panel',
                            '`!cleanup` - Clean up expired channels (Admin)',
                            '`!stats` - View bot statistics (Admin)'
                        ].join('\n'),
                        inline: false
                    },
                    {
                        name: '🎵 **Supported Sources**',
                        value: [
                            '🎥 **YouTube** - Search or paste links',
                            '🎵 **Spotify** - Ad-free playback via metadata',
                            '🔊 **SoundCloud** - Direct track support',
                            '🌐 **Direct URLs** - Various audio formats'
                        ].join('\n'),
                        inline: true
                    },
                    {
                        name: '✨ **Key Features**',
                        value: [
                            '🏠 **Personal Channels** - Your own music space',
                            '🔄 **Auto-cleanup** - Channels delete when inactive',
                            '👑 **Full Control** - You own your channel',
                            '📊 **Rich Interface** - Beautiful embeds & controls',
                            '⚡ **Unlimited** - Create as many channels as needed'
                        ].join('\n'),
                        inline: true
                    }
                )
                .setFooter({
                    text: `Use !help <command> for detailed info | Requested by ${member.user.tag}`,
                    iconURL: member.user.displayAvatarURL()
                })
                .setTimestamp();

            await replyFunction({
                embeds: [helpEmbed]
            });

            logger.logCommand('help', member.user.id, member.guild.id, true);

        } catch (error) {
            logger.error('Error in help command:', error);

            const errorEmbed = new EmbedBuilder()
                .setColor(0xff0000)
                .setTitle('❌ Command Error')
                .setDescription('An error occurred while loading help information.')
                .setTimestamp();

            await replyFunction({
                embeds: [errorEmbed]
            });

            logger.logCommand('help', member.user.id, member.guild.id, false, error);
        }
    },

    getCommandHelp(commandName) {
        const commandDetails = {
            pplay: {
                title: '🎯 !pplay - Create Personal Channel',
                description: 'Creates your own personal music channel instantly',
                usage: [
                    '`!pplay` - Create empty channel',
                    '`!pplay <song>` - Create channel and add song',
                    '`!pplay Never Gonna Give You Up` - Example'
                ],
                features: [
                    '✅ Instant channel creation',
                    '✅ Automatic permission setup',
                    '✅ Optional song queuing',
                    '✅ Auto-delete after 15min inactivity',
                    '✅ Full channel ownership'
                ],
                aliases: '`!pp`, `!personalplay`, `!mychannel`'
            },
            play: {
                title: '🎵 !play - Add Music',
                description: 'Add songs to your personal music channel queue',
                usage: [
                    '`!play <song name>` - Search and add',
                    '`!play <YouTube URL>` - Add from link',
                    '`!play <Spotify URL>` - Add from Spotify',
                    '`!play Bohemian Rhapsody Queen` - Example'
                ],
                features: [
                    '✅ YouTube search integration',
                    '✅ Spotify ad-free playback',
                    '✅ SoundCloud support',
                    '✅ Direct URL support',
                    '✅ Queue position tracking'
                ],
                aliases: '`!p`'
            },
            skip: {
                title: '⏭️ !skip - Skip Song',
                description: 'Skip the currently playing song',
                usage: ['`!skip` - Skip current song'],
                features: [
                    '✅ Instant skip',
                    '✅ Auto-play next in queue',
                    '✅ Owner-only control',
                    '✅ Queue position updates'
                ],
                aliases: '`!s`, `!next`'
            },
            pause: {
                title: '⏸️ !pause - Pause/Resume',
                description: 'Pause or resume music playback',
                usage: ['`!pause` - Toggle pause/resume'],
                features: [
                    '✅ Toggle pause/resume',
                    '✅ Maintains queue position',
                    '✅ Visual status updates',
                    '✅ Owner-only control'
                ],
                aliases: '`!resume`, `!unpause`'
            },
            queue: {
                title: '📝 !queue - View Queue',
                description: 'Display your music queue with pagination',
                usage: [
                    '`!queue` - Show current queue',
                    '`!queue 2` - Show page 2',
                    '`!queue 5` - Show page 5'
                ],
                features: [
                    '✅ Paginated display (10 songs/page)',
                    '✅ Shows current playing song',
                    '✅ Song duration & artist info',
                    '✅ Queue controls reference'
                ],
                aliases: '`!q`, `!list`'
            },
            volume: {
                title: '🔊 !volume - Adjust Volume',
                description: 'Control your personal channel volume',
                usage: [
                    '`!volume` - Show current volume',
                    '`!volume 75` - Set volume to 75%',
                    '`!volume 100` - Max volume'
                ],
                features: [
                    '✅ Range: 1-100%',
                    '✅ Visual volume bar',
                    '✅ Per-channel settings',
                    '✅ Owner-only control'
                ],
                aliases: '`!vol`, `!v`'
            },
            loop: {
                title: '🔁 !loop - Loop Modes',
                description: 'Toggle between different loop modes',
                usage: [
                    '`!loop` - Cycle through modes',
                    '`!loop off` - Disable looping',
                    '`!loop song` - Repeat current song',
                    '`!loop queue` - Repeat entire queue'
                ],
                features: [
                    '✅ Three modes: off/song/queue',
                    '✅ Visual mode indicators',
                    '✅ Smart cycling',
                    '✅ Persistent settings'
                ],
                aliases: '`!repeat`, `!l`'
            },
            shuffle: {
                title: '🔀 !shuffle - Randomize Queue',
                description: 'Randomly shuffle your music queue',
                usage: ['`!shuffle` - Shuffle queue order'],
                features: [
                    '✅ Randomizes pending songs',
                    '✅ Preserves current playing song',
                    '✅ Requires 2+ songs in queue',
                    '✅ Owner-only control'
                ],
                aliases: '`!sh`, `!random`'
            },
            nowplaying: {
                title: '🎶 !nowplaying - Current Song',
                description: 'Show detailed info about the current song',
                usage: ['`!nowplaying` - Show current song info'],
                features: [
                    '✅ Song title, artist, duration',
                    '✅ Progress bar with timestamps',
                    '✅ Audio source information',
                    '✅ Channel settings display',
                    '✅ Control commands reference'
                ],
                aliases: '`!np`, `!current`, `!song`'
            },
            panel: {
                title: '🎛️ !panel - Admin Panel',
                description: 'Open the server administration interface',
                usage: ['`!panel` - Open admin configuration'],
                features: [
                    '✅ Interactive configuration GUI',
                    '✅ Real-time statistics',
                    '✅ Permission management',
                    '✅ Channel cleanup tools',
                    '✅ Server-specific settings'
                ],
                aliases: '`!admin`, `!config`, `!settings`'
            }
        };

        const details = commandDetails[commandName];
        if (!details) return null;

        return new EmbedBuilder()
            .setColor(0x00ff00)
            .setTitle(details.title)
            .setDescription(details.description)
            .addFields(
                {
                    name: '📝 Usage',
                    value: details.usage.join('\n'),
                    inline: false
                },
                {
                    name: '✨ Features',
                    value: details.features.join('\n'),
                    inline: false
                },
                {
                    name: '🔄 Aliases',
                    value: details.aliases,
                    inline: true
                },
                {
                    name: '💡 Need More Help?',
                    value: 'Use `!help` for all commands or join a voice channel and try the command!',
                    inline: true
                }
            )
            .setTimestamp();
    }
};