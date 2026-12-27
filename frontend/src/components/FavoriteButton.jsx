import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { auth } from '../firebase';
import { getFavorites, toggleFavorite } from '../api/cricapi';
import './FavoriteButton.css';

export default function FavoriteButton({ type, itemId, title, imageUrl, extraData }) {
    const [isFav, setIsFav] = useState(false);
    const [loading, setLoading] = useState(true);
    const [user, setUser] = useState(null);
    const navigate = useNavigate();

    useEffect(() => {
        const unsubscribe = auth.onAuthStateChanged(async (currentUser) => {
            setUser(currentUser);
            if (currentUser && itemId) {
                try {
                    const favs = await getFavorites(currentUser.uid);
                    const typeArray = favs[`${type}s`] || [];
                    const exists = typeArray.some(f => f.itemId === itemId.toString());
                    setIsFav(exists);
                } catch (e) {
                    console.error("Error checking favorite status", e);
                }
            } else {
                setIsFav(false);
            }
            setLoading(false);
        });

        return () => unsubscribe();
    }, [itemId, type]);

    const handleToggle = async (e) => {
        e.stopPropagation();
        e.preventDefault();

        if (!user) {
            navigate('/login');
            return;
        }

        try {
            const nextState = !isFav;
            setIsFav(nextState);
            const res = await toggleFavorite(user.uid, type, itemId.toString(), title, imageUrl, extraData);

            if (res.status === 'added') setIsFav(true);
            else if (res.status === 'removed') setIsFav(false);
        } catch (err) {
            console.error("Failed to toggle fav", err);
            setIsFav(isFav);
        }
    };

    if (loading) return null;

    if (!user) {
        return (
            <button
                type="button"
                className="favorite-btn"
                onClick={handleToggle}
                title="Sign in to save favorites"
            >
                <span className="fav-text">Sign in to favourite</span>
            </button>
        );
    }

    return (
        <button
            type="button"
            className={`favorite-btn ${isFav ? 'active' : ''}`}
            onClick={handleToggle}
            title={isFav ? "Remove from favourites" : "Add to favourites"}
        >
            <span className="fav-text">{isFav ? 'Remove from favourites' : '+ Add to favourite'}</span>
        </button>
    );
}
