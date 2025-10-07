import winston from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';
import chalk from 'chalk';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Custom format for console output with colors
const consoleFormat = winston.format.combine(
    winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    winston.format.errors({ stack: true }),
    winston.format.printf(({ timestamp, level, message, stack, ...meta }) => {
        const colorMap = {
            error: chalk.red,
            warn: chalk.yellow,
            info: chalk.blue,
            debug: chalk.green,
            verbose: chalk.cyan
        };

        const colorFn = colorMap[level] || chalk.white;
        const levelFormatted = colorFn(`[${level.toUpperCase()}]`);
        const timestampFormatted = chalk.gray(`[${timestamp}]`);
        
        let logMessage = `${timestampFormatted} ${levelFormatted} ${message}`;
        
        // Add metadata if present
        if (Object.keys(meta).length > 0) {
            logMessage += ` ${chalk.gray(JSON.stringify(meta, null, 2))}`;
        }
        
        // Add stack trace if present
        if (stack) {
            logMessage += `\n${chalk.red(stack)}`;
        }
        
        return logMessage;
    })
);

// File format for structured logging
const fileFormat = winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
);

// Create transports array
const transports = [
    // Console transport
    new winston.transports.Console({
        level: process.env.LOG_LEVEL || 'info',
        format: consoleFormat,
        handleExceptions: true,
        handleRejections: true
    })
];

// Add file transports if not in test environment
if (process.env.NODE_ENV !== 'test') {
    // Daily rotate file for all logs
    transports.push(
        new DailyRotateFile({
            filename: path.join(__dirname, '../../logs/bot-%DATE%.log'),
            datePattern: 'YYYY-MM-DD',
            zippedArchive: true,
            maxSize: process.env.LOG_MAX_SIZE || '10m',
            maxFiles: process.env.LOG_MAX_FILES || '7d',
            level: 'debug',
            format: fileFormat,
            handleExceptions: true,
            handleRejections: true
        })
    );

    // Separate file for errors only
    transports.push(
        new DailyRotateFile({
            filename: path.join(__dirname, '../../logs/error-%DATE%.log'),
            datePattern: 'YYYY-MM-DD',
            zippedArchive: true,
            maxSize: process.env.LOG_MAX_SIZE || '10m',
            maxFiles: process.env.LOG_MAX_FILES || '14d',
            level: 'error',
            format: fileFormat,
            handleExceptions: true,
            handleRejections: true
        })
    );
}

// Create the logger
export const logger = winston.createLogger({
    level: process.env.LOG_LEVEL || 'info',
    format: fileFormat,
    transports,
    exitOnError: false
});

// Add custom methods for structured logging
logger.logCommand = (commandName, userId, guildId, success = true, error = null) => {
    const logData = {
        event: 'command_execution',
        command: commandName,
        userId,
        guildId,
        success,
        timestamp: new Date().toISOString()
    };

    if (error) {
        logData.error = {
            message: error.message,
            stack: error.stack,
            name: error.name
        };
        logger.error('Command execution failed', logData);
    } else {
        logger.info('Command executed successfully', logData);
    }
};

logger.logVoiceEvent = (event, channelId, guildId, userId = null, details = {}) => {
    const logData = {
        event: 'voice_event',
        voiceEvent: event,
        channelId,
        guildId,
        userId,
        details,
        timestamp: new Date().toISOString()
    };

    logger.info('Voice event', logData);
};

logger.logMusicEvent = (event, channelId, track = null, userId = null, details = {}) => {
    const logData = {
        event: 'music_event',
        musicEvent: event,
        channelId,
        userId,
        details,
        timestamp: new Date().toISOString()
    };

    if (track) {
        logData.track = {
            title: track.title,
            artist: track.artist,
            duration: track.duration,
            source: track.source
        };
    }

    logger.info('Music event', logData);
};

logger.logPerformance = (operation, duration, metadata = {}) => {
    const logData = {
        event: 'performance',
        operation,
        duration,
        metadata,
        timestamp: new Date().toISOString()
    };

    if (duration > 1000) {
        logger.warn('Slow operation detected', logData);
    } else {
        logger.debug('Performance metric', logData);
    }
};

logger.logError = (error, context = {}) => {
    const logData = {
        event: 'error',
        error: {
            message: error.message,
            stack: error.stack,
            name: error.name
        },
        context,
        timestamp: new Date().toISOString()
    };

    logger.error('Error occurred', logData);
};

// Stream for Morgan HTTP logging (if web dashboard is enabled)
logger.stream = {
    write: (message) => {
        logger.info(message.trim());
    }
};

// Handle uncaught exceptions and rejections
process.on('uncaughtException', (error) => {
    logger.error('Uncaught Exception', {
        error: {
            message: error.message,
            stack: error.stack,
            name: error.name
        }
    });
    process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
    logger.error('Unhandled Rejection', {
        reason: reason?.message || reason,
        stack: reason?.stack || 'No stack trace available',
        promise
    });
});

export default logger;