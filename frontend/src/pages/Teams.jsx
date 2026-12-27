import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { getInternationalTeams } from '../api/cricapi';
import { getTeamFlagUrl, getTeamInitials } from '../utils/teamFlags';
import BackButton from '../components/BackButton';
import Loader from '../components/Loader';
import './Css/teams.css';

const TEAM_SHORT_NAMES = [
    { short: 'RCB', text: 'Royal Challengers' },
    { short: 'CSK', text: 'Chennai Super' },
    { short: 'MI', text: 'Mumbai Indians' },
    { short: 'KKR', text: 'Knight Riders' },
    { short: 'SRH', text: 'Sunrisers' },
    { short: 'DC', text: 'Delhi Capital' },
    { short: 'PBKS', text: 'Punjab Kings' },
    { short: 'PBKS', text: 'Kings XI Punjab' },
    { short: 'RR', text: 'Rajasthan Royals' },
    { short: 'LSG', text: 'Lucknow Super Giants' },
    { short: 'GT', text: 'Gujarat Titans' },
    { short: 'IND', text: 'India' },
    { short: 'AUS', text: 'Australia' },
    { short: 'ENG', text: 'England' },
    { short: 'PAK', text: 'Pakistan' },
    { short: 'NZ', text: 'New Zealand' },
    { short: 'SA', text: 'South Africa' },
    { short: 'WI', text: 'West Indies' },
    { short: 'SL', text: 'Sri Lanka' },
    { short: 'BAN', text: 'Bangladesh' },
    { short: 'AFG', text: 'Afghanistan' },
    { short: 'IRE', text: 'Ireland' },
    { short: 'ZIM', text: 'Zimbabwe' },
    { short: 'NED', text: 'Netherlands' },
    { short: 'SCO', text: 'Scotland' },
    { short: 'UAE', text: 'United Arab Emirates' },
    { short: 'NEP', text: 'Nepal' },
    { short: 'OMA', text: 'Oman' },
    { short: 'NAM', text: 'Namibia' },
    { short: 'USA', text: 'United States' },
    { short: 'UGA', text: 'Uganda' },
    { short: 'PNG', text: 'Papua New Guinea' },
    { short: 'CAN', text: 'Canada' }
];

const getShortName = (teamName) => {
    if (!teamName) return '';
    const lowerName = teamName.toLowerCase();
    for (const item of TEAM_SHORT_NAMES) {
        if (lowerName.includes(item.text.toLowerCase())) {
            let result = item.short;
            if (lowerName.includes('women') && !item.text.toLowerCase().includes('women')) {
                result += ' W';
            }
            return result;
        }
    }
    const words = teamName.split(' ');
    if (words.length === 1) return teamName.slice(0, 3).toUpperCase();
    return words.map((w) => w[0]).join('').toUpperCase().slice(0, 3);
};

export default function Teams() {
    const [searchParams] = useSearchParams();
    const genderParam = searchParams.get('gender');
    const [teams, setTeams] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [searchTerm, setSearchTerm] = useState('');

    useEffect(() => {
        const fetchTeams = async () => {
            try {
                setLoading(true);
                const { data: intData } = await getInternationalTeams();
                let allTeams = [];
                if (intData && intData.list) {
                    const MAJOR_NATIONS = [
                        "India", "Australia", "England", "South Africa", "New Zealand",
                        "Pakistan", "Sri Lanka", "West Indies", "Bangladesh", "Afghanistan",
                        "Ireland", "Zimbabwe", "Netherlands", "Scotland", "United Arab Emirates",
                        "Nepal", "Oman", "Namibia", "United States", "Uganda", "Papua New Guinea", "Canada",
                        "India Women", "Australia Women", "England Women", "South Africa Women",
                        "New Zealand Women", "Pakistan Women", "Sri Lanka Women", "West Indies Women",
                        "Bangladesh Women", "Ireland Women", "Scotland Women", "Thailand Women"
                    ];
                    const majorLower = MAJOR_NATIONS.map((t) => t.toLowerCase());
                    allTeams = intData.list
                        .filter((item) => item.teamId && majorLower.includes(item.teamName.toLowerCase()))
                        .map((item) => ({ ...item, teamSName: getShortName(item.teamName) }));

                    const existingNames = allTeams.map((t) => t.teamName.toLowerCase());
                    MAJOR_NATIONS.forEach((nation) => {
                        if (!existingNames.includes(nation.toLowerCase())) {
                            allTeams.push({
                                teamId: nation,
                                teamName: nation,
                                teamSName: getShortName(nation),
                                imageId: ''
                            });
                        }
                    });
                }
                setTeams(allTeams);
            } catch (err) {
                console.error("Error fetching teams:", err);
                setError("Failed to load teams. Please try again later.");
            } finally {
                setLoading(false);
            }
        };

        fetchTeams();
    }, []);

    const filteredTeams = teams.filter((team) => {
        const matchesSearch =
            team.teamName.toLowerCase().includes(searchTerm.toLowerCase()) ||
            (team.teamSName && team.teamSName.toLowerCase().includes(searchTerm.toLowerCase()));
        if (genderParam === 'female') {
            return matchesSearch && team.teamName.toLowerCase().includes('women');
        }
        if (genderParam === 'male') {
            return matchesSearch && !team.teamName.toLowerCase().includes('women');
        }
        return matchesSearch;
    });

    if (loading) return <Loader message="Loading Teams..." />;

    if (error) {
        return (
            <div className="error-container">
                <div className="error-message">{error}</div>
            </div>
        );
    }

    return (
        <div className="teams-page-wrapper">
            <div className="teams-container">
                <BackButton />
                <header className="teams-header">
                    <h1>Cricket Teams</h1>
                    <p>
                        {genderParam === 'female'
                            ? "Women's International Cricket Teams"
                            : "Men's International Cricket Teams"}
                    </p>
                    <div className="teams-filters" style={{ marginTop: '20px', maxWidth: '460px', marginInline: 'auto' }}>
                        <input
                            type="text"
                            placeholder="Search teams..."
                            aria-label="Search teams"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            style={{
                                width: '100%',
                                padding: '12px 18px',
                                borderRadius: '8px',
                                border: '1px solid #cbd5e1',
                                fontSize: '1rem',
                                boxSizing: 'border-box'
                            }}
                        />
                    </div>
                </header>

                <div className="teams-grid">
                    {filteredTeams.map((team) => (
                        <Link
                            to={`/teams/${team.teamId}`}
                            state={{ team }}
                            key={team.teamId}
                            className="team-card"
                        >
                            <img
                                src={getTeamFlagUrl(team, team.teamName) || `https://placehold.co/80x54/1e293b/ffffff?text=${encodeURIComponent(getTeamInitials(team.teamName))}`}
                                alt={team.teamName}
                                className="team-flag"
                                onError={(e) => {
                                    e.target.onerror = null;
                                    e.target.src = `https://placehold.co/80x54/1e293b/ffffff?text=${encodeURIComponent(getTeamInitials(team.teamName))}`;
                                }}
                            />
                            <h3>{team.teamName}</h3>
                            <div className="team-short-name">{team.teamSName}</div>
                        </Link>
                    ))}
                </div>

                {filteredTeams.length === 0 && (
                    <p style={{ textAlign: 'center', marginTop: '2rem' }}>
                        No teams found matching "{searchTerm}".
                    </p>
                )}
            </div>
        </div>
    );
}
