/* global SillyTavern, toastr */
import { useState, useEffect, useCallback } from 'react';
import { 
    findImageUrls, 
    archiveImages, 
    saveBackup, 
    getBackup, 
    restoreBackup,
    hasBackup 
} from './archiver';

function App() {
    const [isArchiving, setIsArchiving] = useState(false);
    const [isReverting, setIsReverting] = useState(false);
    const [status, setStatus] = useState('');
    const [backupExists, setBackupExists] = useState(false);
    const [imageCount, setImageCount] = useState(0);

    const getCharacter = useCallback(() => {
        const context = SillyTavern.getContext();
        if (context.characterId === undefined || context.characterId === null) {
            return null;
        }
        return context.characters[context.characterId];
    }, []);

    const checkForImages = useCallback(() => {
        const character = getCharacter();
        if (!character) {
            setImageCount(0);
            setBackupExists(false);
            return;
        }

        // Count remote images in character data
        const urls = new Set();
        
        if (character.first_mes) {
            findImageUrls(character.first_mes).forEach(url => urls.add(url));
        }
        if (character.mes_example) {
            findImageUrls(character.mes_example).forEach(url => urls.add(url));
        }
        if (character.data?.first_mes) {
            findImageUrls(character.data.first_mes).forEach(url => urls.add(url));
        }
        if (character.data?.mes_example) {
            findImageUrls(character.data.mes_example).forEach(url => urls.add(url));
        }
        if (Array.isArray(character.data?.alternate_greetings)) {
            character.data.alternate_greetings.forEach(greeting => {
                if (typeof greeting === 'string') {
                    findImageUrls(greeting).forEach(url => urls.add(url));
                }
            });
        }

        setImageCount(urls.size);
        setBackupExists(hasBackup(character.avatar));
    }, [getCharacter]);

    useEffect(() => {
        checkForImages();

        // Listen for character changes
        const context = SillyTavern.getContext();
        const handleCharChange = () => {
            setStatus('');
            checkForImages();
        };

        context.eventSource.on(context.eventTypes.CHAT_CHANGED, handleCharChange);
        
        return () => {
            context.eventSource.removeListener(context.eventTypes.CHAT_CHANGED, handleCharChange);
        };
    }, [checkForImages]);

    const handleArchive = async () => {
        const character = getCharacter();
        if (!character) {
            toastr.error('No character selected');
            return;
        }

        if (imageCount === 0) {
            toastr.info('No remote images found in character greetings');
            return;
        }

        setIsArchiving(true);
        setStatus('Archiving images...');

        try {
            // Save backup first
            saveBackup(character);
            
            const result = await archiveImages(character);
            
            if (result.downloaded > 0) {
                setStatus(`Archived ${result.downloaded} image(s)${result.failed > 0 ? `, ${result.failed} failed` : ''}`);
                toastr.success(`Archived ${result.downloaded} image(s). Refresh then start a new chat.`);
                setBackupExists(true);
                checkForImages();
            } else if (result.failed > 0) {
                setStatus(`Failed to download ${result.failed} image(s)`);
                toastr.error('Failed to download images');
            } else {
                setStatus('No images were archived');
            }
        } catch (error) {
            console.error('Archive error:', error);
            setStatus('Error: ' + error.message);
            toastr.error('Archive failed: ' + error.message);
        } finally {
            setIsArchiving(false);
        }
    };

    const handleRevert = async () => {
        const character = getCharacter();
        if (!character) {
            toastr.error('No character selected');
            return;
        }

        if (!hasBackup(character.avatar)) {
            toastr.error('No backup found for this character');
            return;
        }

        setIsReverting(true);
        setStatus('Reverting...');

        try {
            await restoreBackup(character.avatar);
            setStatus('Reverted to backup');
            toastr.success('Character data restored from backup');
            checkForImages();
        } catch (error) {
            console.error('Revert error:', error);
            setStatus('Error: ' + error.message);
            toastr.error('Revert failed: ' + error.message);
        } finally {
            setIsReverting(false);
        }
    };

    const handleNewChat = async () => {
        try {
            const context = SillyTavern.getContext();
            await context.executeSlashCommandsWithOptions('/newchat');
            toastr.success('New chat started');
        } catch (error) {
            console.error('New chat error:', error);
            toastr.error('Failed to start new chat');
        }
    };

    const handleRefresh = () => {
        window.location.reload();
    };

    const character = getCharacter();

    return (
        <div className="image-archiver-container">
            <div className="image-archiver-buttons">
                <button 
                    className="menu_button image-archiver-btn archive"
                    onClick={handleArchive}
                    disabled={isArchiving || isReverting || !character}
                    title="Download remote images and update character data"
                >
                    {isArchiving ? (
                        <span className="image-archiver-spinner"></span>
                    ) : (
                        <i className="fa-solid fa-download"></i>
                    )}
                    <span>Archive Images</span>
                </button>

                <button 
                    className="menu_button image-archiver-btn revert"
                    onClick={handleRevert}
                    disabled={isArchiving || isReverting || !character || !backupExists}
                    title="Restore character data from backup"
                >
                    {isReverting ? (
                        <span className="image-archiver-spinner"></span>
                    ) : (
                        <i className="fa-solid fa-rotate-left"></i>
                    )}
                    <span>Revert</span>
                </button>
            </div>

            {character && (
                <div className="image-archiver-buttons" style={{ marginTop: '8px' }}>
                    <button 
                        className="menu_button image-archiver-btn refresh"
                        onClick={handleRefresh}
                        title="Refresh page to reload character data"
                    >
                        <i className="fa-solid fa-refresh"></i>
                        <span>Refresh</span>
                    </button>
                    <button 
                        className="menu_button image-archiver-btn newchat"
                        onClick={handleNewChat}
                        title="Start a new chat to see archived images"
                    >
                        <i className="fa-solid fa-plus"></i>
                        <span>New Chat</span>
                    </button>
                </div>
            )}

            {character && (
                <div className="image-archiver-status">
                    {status || (imageCount > 0 
                        ? `Found ${imageCount} remote image(s)` 
                        : 'No remote images detected')}
                </div>
            )}

            {backupExists && (
                <div className="image-archiver-backup-info">
                    <i className="fa-solid fa-check-circle"></i>
                    <span>Backup available</span>
                </div>
            )}

            {!character && (
                <div className="image-archiver-info">
                    Select a character to archive images from their greetings.
                </div>
            )}
        </div>
    );
}

export default App;
