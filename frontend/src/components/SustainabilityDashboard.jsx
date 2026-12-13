import { useEffect, useState } from "react";

const API_BASE = "http://localhost:5000/api";

function SustainabilityDashboard({ onGoToMarketplace }) {
    const [stats, setStats] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const fetchStats = async () => {
        try {
            setLoading(true);
            const res = await fetch(`${API_BASE}/sustainability/stats`);
            if (res.ok) {
                const data = await res.json();
                setStats(data);
                setError("");
            } else {
                throw new Error("Unable to fetch live campus sustainability metrics.");
            }
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchStats();
    }, []);

    if (loading) {
        return <div className="loading-spinner">Loading campus sustainability & reuse analytics...</div>;
    }

    if (error && !stats) {
        return (
            <div className="error-alert">
                <p>Could not load live sustainability metrics: {error}</p>
                <button type="button" className="btn-secondary" onClick={fetchStats}>↻ Retry</button>
            </div>
        );
    }

    const { summary, reuse_breakdown, environmental_impact, verification_health } = stats || {};

    return (
        <div className="sustainability-dashboard-view">
            {/* Header */}
            <header className="sustainability-hero">
                <div className="sustainability-badge">🌱 CIRCULAR CAMPUS METRICS &bull; LIVE DATABASE ANALYTICS</div>
                <h1>Campus Sustainability & Resource Reuse Impact</h1>
                <p>
                    Every textbook passed on, calculator borrowed, and development board reused directly prevents virgin raw material extraction and keeps plastic and e-waste out of campus landfills.
                </p>
                <div className="hero-metrics-grid">
                    <div className="hero-metric-card">
                        <span className="h-num">₹{summary?.total_student_savings_inr?.toLocaleString("en-IN") || 0}</span>
                        <span className="h-label">Total Student Money Saved</span>
                    </div>
                    <div className="hero-metric-card">
                        <span className="h-num">{summary?.completed_exchanges || 0}</span>
                        <span className="h-label">Completed Peer Exchanges</span>
                    </div>
                    <div className="hero-metric-card highlight-green">
                        <span className="h-num">{environmental_impact?.total_waste_diverted_kg || 0} kg</span>
                        <span className="h-label">Solid Waste Diverted from Landfills</span>
                    </div>
                    <div className="hero-metric-card">
                        <span className="h-num">{summary?.verification_completion_rate_pct || 100}%</span>
                        <span className="h-label">Campus Verification Rate</span>
                    </div>
                </div>
            </header>

            {/* Environmental Impact Breakdown */}
            <section className="sustainability-section">
                <h3 className="section-title">🌍 Measured Environmental & Carbon Savings</h3>
                <div className="impact-cards-grid">
                    <div className="impact-card">
                        <span className="impact-icon">📚</span>
                        <div className="impact-data">
                            <h4>{environmental_impact?.paper_waste_prevented_kg || 0} kg</h4>
                            <span className="impact-subtitle">Paper & Textbooks Preserved</span>
                            <p>Directly saves trees and virgin pulp needed for new semester book prints.</p>
                        </div>
                    </div>

                    <div className="impact-card">
                        <span className="impact-icon">⚡</span>
                        <div className="impact-data">
                            <h4>{environmental_impact?.ewaste_prevented_kg || 0} kg</h4>
                            <span className="impact-subtitle">E-Waste Prevented</span>
                            <p>Prevents hazardous heavy metals (lead, mercury, cadmium) from discarded microcontrollers & lab kits.</p>
                        </div>
                    </div>

                    <div className="impact-card">
                        <span className="impact-icon">🔬</span>
                        <div className="impact-data">
                            <h4>{environmental_impact?.lab_hardware_saved_kg || 0} kg</h4>
                            <span className="impact-subtitle">Lab Hardware Reused</span>
                            <p>Engineering drafters, breadboards, and sensors recirculated to upcoming batches.</p>
                        </div>
                    </div>

                    <div className="impact-card highlight-co2">
                        <span className="impact-icon">🍃</span>
                        <div className="impact-data">
                            <h4>{environmental_impact?.co2_equivalent_prevented_kg || 0} kg CO₂e</h4>
                            <span className="impact-subtitle">Emissions Avoided</span>
                            <p>Avoided manufacturing & supply-chain greenhouse gas emissions.</p>
                        </div>
                    </div>
                </div>

                <div className="methodology-note-box">
                    <strong>📐 Methodological Basis:</strong>
                    <span> {environmental_impact?.calculation_methodology}</span>
                </div>
            </section>

            {/* Circular Economy Breakdown */}
            <section className="sustainability-section">
                <h3 className="section-title">🔄 Circular Economy & Peer Exchange Breakdown</h3>
                <div className="circular-breakdown-grid">
                    <div className="circular-stat-box">
                        <span className="circular-num">{reuse_breakdown?.peer_sales || 0}</span>
                        <span className="circular-tag">💰 Discounted Peer Sales</span>
                        <p>Passing on academic gear at affordable rates between senior and junior peers.</p>
                    </div>

                    <div className="circular-stat-box highlight-donate">
                        <span className="circular-num">{reuse_breakdown?.free_campus_donations || 0}</span>
                        <span className="circular-tag">🎁 100% Free Campus Donations</span>
                        <p>Passed on completely free of charge to students in need. Zero financial barrier.</p>
                    </div>

                    <div className="circular-stat-box">
                        <span className="circular-num">{reuse_breakdown?.semester_borrows || 0}</span>
                        <span className="circular-tag">🤝 Temporary Semester Borrows</span>
                        <p>Lab instruments and tools borrowed for specific project weeks rather than buying new.</p>
                    </div>

                    <div className="circular-stat-box">
                        <span className="circular-num">{summary?.total_students || 0}</span>
                        <span className="circular-tag">👥 Registered Campus Students</span>
                        <p>Active community of verified engineering students championing campus reuse.</p>
                    </div>
                </div>
            </section>

            {/* Verification & Trust Health */}
            <section className="sustainability-section">
                <h3 className="section-title">🛡️ Campus Verification & 35-Day Expiry Health</h3>
                <div className="verification-health-row">
                    <div className="health-card green">
                        <span className="health-dot green">●</span>
                        <div>
                            <strong>{verification_health?.verified_active || 0} Verified Active Listings</strong>
                            <p>Valid camera & location proof verified within the 35-day cycle.</p>
                        </div>
                    </div>

                    <div className="health-card orange">
                        <span className="health-dot orange">●</span>
                        <div>
                            <strong>{verification_health?.reverification_due || 0} In 7-Day Renewal Grace Period</strong>
                            <p>Listing older than 35 days pending seller re-verification or re-upload.</p>
                        </div>
                    </div>

                    <div className="health-card gray">
                        <span className="health-dot gray">●</span>
                        <div>
                            <strong>{verification_health?.paused_for_expiry || 0} Automatically Paused (42d+)</strong>
                            <p>Unverified listings safely hidden from public discovery until renewed by owner.</p>
                        </div>
                    </div>
                </div>
            </section>

            <div className="sustainability-footer-actions">
                <button type="button" className="btn-primary" onClick={onGoToMarketplace}>
                    ← Explore Verified Campus Marketplace
                </button>
                <button type="button" className="btn-secondary" onClick={fetchStats}>
                    ↻ Refresh Live Analytics
                </button>
            </div>
        </div>
    );
}

export default SustainabilityDashboard;
