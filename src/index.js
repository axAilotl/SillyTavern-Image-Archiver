import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './style.css';

const extensionName = 'image-archiver';
const extensionFolderPath = `scripts/extensions/third-party/SillyTavern-Image-Archiver`;

// Wait for SillyTavern to be ready
jQuery(async () => {
    const settingsHtml = `
        <div id="image-archiver-settings" class="extension_settings">
            <div class="inline-drawer">
                <div class="inline-drawer-toggle inline-drawer-header">
                    <b>Image Archiver</b>
                    <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
                </div>
                <div class="inline-drawer-content">
                    <div id="image-archiver-root"></div>
                </div>
            </div>
        </div>
    `;

    $('#extensions_settings').append(settingsHtml);

    const rootElement = document.getElementById('image-archiver-root');
    if (rootElement) {
        const root = ReactDOM.createRoot(rootElement);
        root.render(
            <React.StrictMode>
                <App />
            </React.StrictMode>
        );
    }
});
