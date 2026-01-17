import React from 'react';

export type FlashDirection = 'none' | 'top' | 'right' | 'bottom' | 'left' | 'all';

interface PhotometricFlashProps {
    direction: FlashDirection;
}

export const PhotometricFlash: React.FC<PhotometricFlashProps> = ({ direction }) => {
    if (direction === 'none') return null;

    return (
        <div style={{
            position: 'fixed',
            top: 0,
            left: 0,
            width: '100vw',
            height: '100vh',
            zIndex: 9999,
            backgroundColor: '#000',
            pointerEvents: 'none', // Allow clicks to pass through if needed, though usually we block interaction
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
        }}>
            {/* Active Light Segment */}
            <div style={{
                backgroundColor: '#FFF',
                width: direction === 'left' || direction === 'right' ? '30vw' : '100vw',
                height: direction === 'top' || direction === 'bottom' ? '30vh' : '100vh',
                position: 'absolute',
                top: direction === 'bottom' ? 'auto' : 0,
                bottom: direction === 'top' ? 'auto' : 0,
                left: direction === 'right' ? 'auto' : 0,
                right: direction === 'left' ? 'auto' : 0,
                margin: 'auto',
                // Center fill for 'all' (e.g. for simple flash or color calib)
                ...(direction === 'all' ? { width: '100vw', height: '100vh' } : {})
            }} />

            {/* Optional: Guide/Central Hole could be added here if we want the user to see themselves clearly */}
        </div>
    );
};
