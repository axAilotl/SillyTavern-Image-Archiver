/* global SillyTavern */

const BACKUP_STORAGE_KEY = 'image_archiver_backups';
const PROXY_ENDPOINT = '/api/plugins/image-archiver/fetch-image';
const SAVE_ENDPOINT = '/api/plugins/image-archiver/save-image';

/**
 * Find all remote image URLs in text content.
 * Looks for Markdown ![alt](url) and HTML <img src="url"> syntax.
 * @param {string} text Text to search
 * @returns {string[]} Array of remote image URLs
 */
export function findImageUrls(text) {
    const urls = [];
    
    if (!text || typeof text !== 'string') {
        return urls;
    }

    // Markdown image syntax: ![alt](https://...)
    const markdownRegex = /!\[.*?\]\((https?:\/\/[^\s\)]+)\)/gi;
    let match;
    while ((match = markdownRegex.exec(text)) !== null) {
        urls.push(match[1]);
    }

    // HTML img tag syntax: <img src="https://...">
    const htmlRegex = /<img[^>]+src=["'](https?:\/\/[^"']+)["'][^>]*>/gi;
    while ((match = htmlRegex.exec(text)) !== null) {
        urls.push(match[1]);
    }

    return urls;
}

/**
 * Get file extension from URL or content type.
 * @param {string} url Image URL
 * @param {string} [contentType] MIME type
 * @returns {string} File extension without dot
 */
function getExtension(url, contentType) {
    // Try content type first
    if (contentType) {
        const typeMap = {
            'image/png': 'png',
            'image/jpeg': 'jpg',
            'image/jpg': 'jpg',
            'image/gif': 'gif',
            'image/webp': 'webp',
            'image/bmp': 'bmp',
        };
        for (const [mime, ext] of Object.entries(typeMap)) {
            if (contentType.includes(mime)) {
                return ext;
            }
        }
    }
    
    // Try URL
    try {
        const urlPath = new URL(url).pathname;
        const ext = urlPath.split('.').pop()?.toLowerCase();
        if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'].includes(ext)) {
            return ext === 'jpeg' ? 'jpg' : ext;
        }
    } catch (e) {
        // Invalid URL
    }
    
    return 'png';
}

/**
 * Generate a filename from URL.
 * @param {string} url Image URL
 * @param {number} index Index for uniqueness
 * @returns {string} Generated filename
 */
function generateFilename(url, index) {
    try {
        const urlObj = new URL(url);
        let name = urlObj.pathname.split('/').pop() || '';
        // Remove extension and sanitize
        name = name.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_');
        if (!name || name.length < 2) {
            name = `image_${index}`;
        }
        return name;
    } catch (e) {
        return `image_${index}`;
    }
}

/**
 * Fetch image via server proxy (bypasses CORS).
 * @param {string} url Remote image URL
 * @returns {Promise<{base64: string, contentType: string}>}
 */
async function fetchViaProxy(url) {
    const context = SillyTavern.getContext();
    
    const response = await fetch(PROXY_ENDPOINT, {
        method: 'POST',
        headers: context.getRequestHeaders(),
        body: JSON.stringify({ url }),
    });

    if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.error || `Proxy error: ${response.status}`);
    }

    return await response.json();
}

/**
 * Try direct fetch first, fall back to proxy.
 * @param {string} url Remote image URL
 * @returns {Promise<{base64: string, contentType: string}>}
 */
async function fetchImage(url) {
    // Try direct fetch first (works for CORS-enabled hosts)
    try {
        const response = await fetch(url, { 
            method: 'GET',
            mode: 'cors',
        });
        
        if (response.ok) {
            const blob = await response.blob();
            const base64 = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result.split(',')[1]);
                reader.onerror = reject;
                reader.readAsDataURL(blob);
            });
            return { base64, contentType: blob.type };
        }
    } catch (e) {
        // Direct fetch failed, try proxy
        console.log('Direct fetch failed, trying proxy:', url);
    }

    // Fall back to server proxy
    return await fetchViaProxy(url);
}

/**
 * Save image via plugin endpoint (supports nested paths).
 * @param {string} base64 Base64 image data
 * @param {string} characterName Character folder name
 * @param {string} filename Filename without extension
 * @param {string} extension File extension
 * @returns {Promise<string>} Local path to saved image
 */
async function saveImage(base64, characterName, filename, extension) {
    const context = SillyTavern.getContext();
    
    const response = await fetch(SAVE_ENDPOINT, {
        method: 'POST',
        headers: context.getRequestHeaders(),
        body: JSON.stringify({
            base64,
            characterName,
            subFolder: '', // Save directly to character folder so gallery can find them
            filename,
            extension,
        }),
    });

    if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.error || 'Save failed');
    }

    const { path: localPath } = await response.json();
    return localPath;
}

/**
 * Download image and save to server.
 * @param {string} url Remote image URL
 * @param {string} characterName Character folder name
 * @param {number} index Image index for naming
 * @returns {Promise<{success: boolean, localPath?: string, error?: string}>}
 */
async function downloadAndSaveImage(url, characterName, index) {
    try {
        const { base64, contentType } = await fetchImage(url);
        
        const extension = getExtension(url, contentType);
        const filename = `greetings_${generateFilename(url, index)}`;
        
        const localPath = await saveImage(base64, characterName, filename, extension);
        
        return { success: true, localPath };
    } catch (error) {
        console.error(`Failed to download ${url}:`, error);
        return { success: false, error: error.message };
    }
}

/**
 * Replace image URLs in text with local paths.
 * @param {string} text Original text
 * @param {Map<string, string>} urlMap Map of original URL to local path
 * @returns {string} Text with replaced URLs
 */
function replaceImageUrls(text, urlMap) {
    if (!text || typeof text !== 'string') {
        return text;
    }

    let result = text;

    for (const [originalUrl, localPath] of urlMap.entries()) {
        // Escape special regex characters in URL
        const escapedUrl = originalUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        
        // Replace in Markdown syntax
        const mdRegex = new RegExp(`(!\\[.*?\\]\\()${escapedUrl}(\\))`, 'gi');
        result = result.replace(mdRegex, `$1${localPath}$2`);
        
        // Replace in HTML img tags
        const htmlRegex = new RegExp(`(<img[^>]+src=["'])${escapedUrl}(["'][^>]*>)`, 'gi');
        result = result.replace(htmlRegex, `$1${localPath}$2`);
    }

    return result;
}

/**
 * Archive all images in character greetings.
 * @param {object} character Character data object
 * @returns {Promise<{downloaded: number, failed: number}>}
 */
export async function archiveImages(character) {
    const context = SillyTavern.getContext();
    
    // Collect all unique remote URLs
    const allUrls = new Set();
    
    if (character.first_mes) {
        findImageUrls(character.first_mes).forEach(url => allUrls.add(url));
    }
    if (character.mes_example) {
        findImageUrls(character.mes_example).forEach(url => allUrls.add(url));
    }
    if (character.data?.first_mes) {
        findImageUrls(character.data.first_mes).forEach(url => allUrls.add(url));
    }
    if (character.data?.mes_example) {
        findImageUrls(character.data.mes_example).forEach(url => allUrls.add(url));
    }
    if (Array.isArray(character.data?.alternate_greetings)) {
        character.data.alternate_greetings.forEach(greeting => {
            if (typeof greeting === 'string') {
                findImageUrls(greeting).forEach(url => allUrls.add(url));
            }
        });
    }

    if (allUrls.size === 0) {
        return { downloaded: 0, failed: 0 };
    }

    // Character folder name (avatar without extension)
    const characterName = character.avatar.replace(/\.[^/.]+$/, '');
    
    // Download all images and build URL map
    const urlMap = new Map();
    let downloaded = 0;
    let failed = 0;
    let index = 0;

    for (const url of allUrls) {
        const result = await downloadAndSaveImage(url, characterName, index);
        if (result.success && result.localPath) {
            urlMap.set(url, result.localPath);
            downloaded++;
        } else {
            failed++;
            console.warn(`Failed to download ${url}: ${result.error}`);
        }
        index++;
    }

    if (urlMap.size === 0) {
        return { downloaded, failed };
    }

    // Build the update object with replaced URLs
    const update = {
        avatar: character.avatar,
    };

    if (character.first_mes) {
        update.first_mes = replaceImageUrls(character.first_mes, urlMap);
    }
    if (character.mes_example) {
        update.mes_example = replaceImageUrls(character.mes_example, urlMap);
    }
    
    // Handle V2 data structure
    if (character.data) {
        update.data = {};
        
        if (character.data.first_mes) {
            update.data.first_mes = replaceImageUrls(character.data.first_mes, urlMap);
        }
        if (character.data.mes_example) {
            update.data.mes_example = replaceImageUrls(character.data.mes_example, urlMap);
        }
        if (Array.isArray(character.data.alternate_greetings)) {
            update.data.alternate_greetings = character.data.alternate_greetings.map(greeting => {
                if (typeof greeting === 'string') {
                    return replaceImageUrls(greeting, urlMap);
                }
                return greeting;
            });
        }
    }

    // Save updated character data using merge-attributes
    const mergeResponse = await fetch('/api/characters/merge-attributes', {
        method: 'POST',
        headers: context.getRequestHeaders(),
        body: JSON.stringify(update),
    });

    if (!mergeResponse.ok) {
        const errorData = await mergeResponse.json().catch(() => ({}));
        throw new Error(errorData.message || 'Failed to save character data');
    }

    // Reload character to reflect changes
    await context.reloadCurrentChat();

    return { downloaded, failed };
}

/**
 * Save a backup of character's greeting data.
 * @param {object} character Character data
 */
export function saveBackup(character) {
    const backups = getBackups();
    
    backups[character.avatar] = {
        timestamp: Date.now(),
        first_mes: character.first_mes,
        mes_example: character.mes_example,
        data: character.data ? {
            first_mes: character.data.first_mes,
            mes_example: character.data.mes_example,
            alternate_greetings: character.data.alternate_greetings,
        } : null,
    };

    localStorage.setItem(BACKUP_STORAGE_KEY, JSON.stringify(backups));
}

/**
 * Get all backups from storage.
 * @returns {object} Backups object keyed by avatar
 */
function getBackups() {
    try {
        const stored = localStorage.getItem(BACKUP_STORAGE_KEY);
        return stored ? JSON.parse(stored) : {};
    } catch (e) {
        return {};
    }
}

/**
 * Get backup for a specific character.
 * @param {string} avatar Character avatar filename
 * @returns {object|null} Backup data or null
 */
export function getBackup(avatar) {
    return getBackups()[avatar] || null;
}

/**
 * Check if backup exists for character.
 * @param {string} avatar Character avatar filename
 * @returns {boolean}
 */
export function hasBackup(avatar) {
    return !!getBackups()[avatar];
}

/**
 * Restore character data from backup.
 * @param {string} avatar Character avatar filename
 */
export async function restoreBackup(avatar) {
    const backup = getBackup(avatar);
    if (!backup) {
        throw new Error('No backup found');
    }

    const context = SillyTavern.getContext();

    // Build restore update
    const update = {
        avatar: avatar,
        first_mes: backup.first_mes,
        mes_example: backup.mes_example,
    };

    if (backup.data) {
        update.data = {
            first_mes: backup.data.first_mes,
            mes_example: backup.data.mes_example,
            alternate_greetings: backup.data.alternate_greetings,
        };
    }

    // Save restored character data
    const mergeResponse = await fetch('/api/characters/merge-attributes', {
        method: 'POST',
        headers: context.getRequestHeaders(),
        body: JSON.stringify(update),
    });

    if (!mergeResponse.ok) {
        const errorData = await mergeResponse.json().catch(() => ({}));
        throw new Error(errorData.message || 'Failed to restore character data');
    }

    // Reload character
    await context.reloadCurrentChat();
}
