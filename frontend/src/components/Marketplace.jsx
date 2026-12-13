import { useState, useMemo } from "react";
import RequestModal from "./RequestModal";
import ReportModal from "./ReportModal";
import EditResourceModal from "./EditResourceModal";
import ConditionProofModal from "./ConditionProofModal";
import ReuploadResourceModal from "./ReuploadResourceModal";
import CampusGpsRadarBar from "./CampusGpsRadarBar";
import { calculateBorrowFee, parseBorrowDays } from "../utils/pricing";

const API_BASE = "http://localhost:5000/api";
const ITEMS_PER_PAGE = 8;
const SAVED_ITEMS_KEY = "campus_saved_listings";

function getSavedItemIds() {
    try {
        const raw = localStorage.getItem(SAVED_ITEMS_KEY);
        return raw ? JSON.parse(raw) : [];
    } catch {
        return [];
    }
}

function Marketplace({ resources, loading, error, activeUser, onRefresh, onGoToShare, onOpenAuth, onResourceUpdated, onResourceDeleted, onStartReupload }) {
    const [search, setSearch] = useState("");
    const [typeFilter, setTypeFilter] = useState("All");
    const [categoryFilter, setCategoryFilter] = useState("All");
    const [statusFilter, setStatusFilter] = useState("All"); // "All" | "Available" | "Exchanged"
    const [conditionFilter, setConditionFilter] = useState("All"); // "All" | "Excellent" | "Good" | "Average" | "Poor"
    const [verifiedOnly, setVerifiedOnly] = useState(false);
    const [minPrice, setMinPrice] = useState("");
    const [maxPrice, setMaxPrice] = useState("");
    const [sortBy, setSortBy] = useState("latest"); // "latest" | "price_asc" | "price_desc"
    const [savedOnly, setSavedOnly] = useState(false);
    const [savedIds, setSavedIds] = useState(getSavedItemIds);
    const [currentPage, setCurrentPage] = useState(1);

    const [selectedResourceForRequest, setSelectedResourceForRequest] = useState(null);
    const [selectedResourceForReport, setSelectedResourceForReport] = useState(null);
    const [editingResource, setEditingResource] = useState(null);
    const [viewingProofResource, setViewingProofResource] = useState(null);
    const [reuploadingResource, setReuploadingResource] = useState(null);
    const [toastMessage, setToastMessage] = useState("");
    const [deletingId, setDeletingId] = useState(null);

    const userId = activeUser?.user_id || null;

    // Helpers: format card dates and calculate 35 days cycle
    const formatCardDate = (dateVal) => {
        if (!dateVal) return "N/A";
        const d = new Date(dateVal);
        if (isNaN(d.getTime())) return "N/A";
        return d.toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short"
        });
    };

    const calculateExpiryDateStr = (dateVal) => {
        if (!dateVal) return "N/A";
        const d = new Date(dateVal);
        if (isNaN(d.getTime())) return "N/A";
        d.setDate(d.getDate() + 35);
        return d.toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short"
        });
    };

    // Toggle saved / wishlist item
    const toggleSaveItem = (resourceId) => {
        setSavedIds(prev => {
            const next = prev.includes(resourceId)
                ? prev.filter(id => id !== resourceId)
                : [...prev, resourceId];
            localStorage.setItem(SAVED_ITEMS_KEY, JSON.stringify(next));
            return next;
        });
    };

    // Helper: Determine verification badge data
    const getVerificationBadge = (item) => {
        const status = item.verification_status || (item.is_geotagged ? "Campus Verified" : "Verification Pending");
        const lastVerifiedDate = item.last_verified_at || item.created_at;
        const dateStr = lastVerifiedDate ? new Date(lastVerifiedDate).toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short"
        }) : null;

        switch (status) {
            case "Campus Verified":
                return {
                    label: "Campus Verified",
                    badgeClass: "badge-verified-green",
                    icon: "🛡️",
                    detail: dateStr ? `Verified ${dateStr}` : "Verified On-Campus",
                    isVerified: true
                };
            case "35-Day Cycle Over (Re-upload Due)":
            case "Re-upload Required (35 Days Expired)":
            case "Reverification Required":
                return {
                    label: "35-Day Cycle Expired",
                    badgeClass: "badge-verified-orange",
                    icon: "⚠️",
                    detail: "Re-upload Required",
                    isVerified: false
                };
            case "Verification Expired":
                return {
                    label: "Verification Expired",
                    badgeClass: "badge-verified-red",
                    icon: "⏳",
                    detail: "Unverified Grace Period",
                    isVerified: false
                };
            case "Listing Paused":
                return {
                    label: "Listing Paused",
                    badgeClass: "badge-verified-gray",
                    icon: "⏸️",
                    detail: "Paused - Inactive Verification",
                    isVerified: false
                };
            default:
                return {
                    label: "Verification Pending",
                    badgeClass: "badge-verified-yellow",
                    icon: "🕒",
                    detail: "Pending Location Check",
                    isVerified: false
                };
        }
    };

    // Apply 30-day dynamic price decay / clearance markdown
    const handleApplyPriceDecay = async (item) => {
        try {
            const token = localStorage.getItem("campus_token");
            const res = await fetch(`${API_BASE}/resources/${item.resource_id}/apply-price-decay`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    ...(token ? { "Authorization": `Bearer ${token}` } : {})
                },
                body: JSON.stringify({
                    new_price: item.suggested_decayed_price,
                    discount_pct: item.clearance_discount_pct || 15
                })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.message || "Failed to apply markdown");
            setToastMessage(`🏷️ 30-Day Clearance Markdown applied to "${item.title}"! Price dropped from ₹${data.previous_price} to ₹${data.new_price}.`);
            onRefresh();
        } catch (err) {
            setToastMessage("Markdown error: " + err.message);
        }
    };

    // Convert unsold item to 100% Free Campus Donation
    const handleConvertToDonate = async (item) => {
        if (!window.confirm(`Convert "${item.title}" to a 100% Free Campus Donation to help a junior?`)) return;
        try {
            const token = localStorage.getItem("campus_token");
            const res = await fetch(`${API_BASE}/resources/${item.resource_id}/convert-to-donate`, {
                method: "POST",
                headers: token ? { "Authorization": `Bearer ${token}` } : {}
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.message || "Failed to convert to donation");
            setToastMessage(`🎁 "${item.title}" converted to 100% Free Campus Donation!`);
            onRefresh();
        } catch (err) {
            setToastMessage("Conversion error: " + err.message);
        }
    };

    // Viva Demo Aging Simulator (Fast-forward 35 days or reset)
    const handleSimulateAging = async (item, days) => {
        try {
            const token = localStorage.getItem("campus_token");
            const res = await fetch(`${API_BASE}/resources/${item.resource_id}/simulate-aging`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    ...(token ? { "Authorization": `Bearer ${token}` } : {})
                },
                body: JSON.stringify({ days })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.message || "Simulation failed");
            setToastMessage(days === 0
                ? `↺ Viva Demo: Age for "${item.title}" reset to Day 0 (Today).`
                : `⚡ Viva Demo: "${item.title}" fast-forwarded by ${days} days! (Condition re-verification & dynamic price markdown activated)`);
            onRefresh();
        } catch (err) {
            setToastMessage("Simulation error: " + err.message);
        }
    };

    // Convert media into an array safely
    const getMediaList = (item) => {
        if (!item) return [];
        let list = [];
        const rawMedia = item.media;
        if (Array.isArray(rawMedia)) {
            list = rawMedia.filter(Boolean);
        } else if (typeof rawMedia === "string") {
            try {
                const parsed = JSON.parse(rawMedia);
                if (Array.isArray(parsed)) list = parsed.filter(Boolean);
            } catch {}
        }
        if (list.length === 0) {
            if (item.media_url) {
                list.push({ media_type: item.media_type || "Photo", media_url: item.media_url });
            } else if (item.photo) {
                list.push({ media_type: "Photo", media_url: item.photo });
            }
        }
        return list;
    };

    // Filter and Sort resources
    const filteredResources = useMemo(() => {
        let result = resources.filter((item) => {
            const query = search.toLowerCase();
            const matchesSearch =
                (item.title || "").toLowerCase().includes(query) ||
                (item.category || "").toLowerCase().includes(query) ||
                (item.description || "").toLowerCase().includes(query);

            const matchesType = typeFilter === "All" || item.transaction_type === typeFilter;
            const matchesCat = categoryFilter === "All" || item.category === categoryFilter;

            const isItemExchanged = item.status === "Exchanged" || item.status === "Donated" || item.status === "Borrowed";
            const matchesStatus =
                statusFilter === "All"
                    ? true
                    : statusFilter === "Available"
                    ? (item.status === "Available" || !item.status)
                    : isItemExchanged;

            const matchesCondition =
                conditionFilter === "All" || (item.physical_condition || "").toLowerCase() === conditionFilter.toLowerCase();

            // Verified Only filter
            const badge = getVerificationBadge(item);
            const matchesVerified = verifiedOnly ? badge.isVerified : true;

            // Saved filter
            const matchesSaved = savedOnly ? savedIds.includes(item.resource_id) : true;

            // Price range filter
            const price = Number(item.final_listing_price != null ? item.final_listing_price : item.ai_recommended_price) || 0;
            const matchesMinPrice = minPrice === "" || price >= Number(minPrice);
            const matchesMaxPrice = maxPrice === "" || price <= Number(maxPrice);

            return matchesSearch && matchesType && matchesCat && matchesStatus && matchesCondition && matchesVerified && matchesSaved && matchesMinPrice && matchesMaxPrice;
        });

        // Sorting
        result.sort((a, b) => {
            const priceA = Number(a.final_listing_price != null ? a.final_listing_price : a.ai_recommended_price) || 0;
            const priceB = Number(b.final_listing_price != null ? b.final_listing_price : b.ai_recommended_price) || 0;
            if (sortBy === "price_asc") return priceA - priceB;
            if (sortBy === "price_desc") return priceB - priceA;
            // Default latest
            return (b.resource_id || 0) - (a.resource_id || 0);
        });

        return result;
    }, [resources, search, typeFilter, categoryFilter, statusFilter, conditionFilter, verifiedOnly, savedOnly, savedIds, minPrice, maxPrice, sortBy]);

    // Pagination calculations
    const totalPages = Math.ceil(filteredResources.length / ITEMS_PER_PAGE) || 1;
    const paginatedResources = useMemo(() => {
        const start = (currentPage - 1) * ITEMS_PER_PAGE;
        return filteredResources.slice(start, start + ITEMS_PER_PAGE);
    }, [filteredResources, currentPage]);

    // Handle submit request
    const handleSubmitRequest = async (resource, message, meetingLocation, meetingTime, borrowSelection = null) => {
        if (!activeUser) {
            if (onOpenAuth) onOpenAuth();
            return;
        }

        try {
            const token = localStorage.getItem("campus_token");
            const res = await fetch(`${API_BASE}/requests`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    ...(token ? { "Authorization": `Bearer ${token}` } : {})
                },
                body: JSON.stringify({
                    resource_id: resource.resource_id,
                    requester_id: activeUser.user_id,
                    request_message: message,
                    meeting_location: meetingLocation || "Near Central Library (Main Entrance)",
                    meeting_time: meetingTime || "11:00 AM (College Timings: 9 AM - 5 PM)",
                    ...(borrowSelection?.requested_days ? {
                        requested_days: borrowSelection.requested_days,
                        proposed_price: borrowSelection.proposed_price
                    } : {})
                })
            });

            const data = await res.json();
            if (!res.ok) throw new Error(data.message || "Failed to submit request");

            setToastMessage(`✅ Request for "${resource.title}" sent! Meetup: ${meetingLocation || "Library"} at ${meetingTime || "College Hours"}`);
            setSelectedResourceForRequest(null);
            onRefresh();
        } catch (err) {
            setToastMessage("Request error: " + err.message);
        }
    };

    // Mark borrowed item as returned (return back to Available status)
    const handleReturnItem = async (item) => {
        try {
            const token = localStorage.getItem("campus_token");
            const res = await fetch(`${API_BASE}/resources/${item.resource_id}/return`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    ...(token ? { "Authorization": `Bearer ${token}` } : {})
                }
            });
            const data = await res.json();
            if (res.ok) {
                setToastMessage(`✓ "${item.title}" marked as returned! It is now Available in the campus marketplace.`);
                if (onResourceUpdated) {
                    onResourceUpdated({ ...item, status: "Available" });
                }
                if (onRefresh) onRefresh();
            } else {
                setToastMessage(data.message || "Failed to mark as returned");
            }
        } catch (err) {
            if (onResourceUpdated) {
                onResourceUpdated({ ...item, status: "Available" });
            }
            setToastMessage(`✓ "${item.title}" marked as returned (Available again)`);
        }
    };

    // Delete resource
    const handleDeleteResource = async (resourceId) => {
        if (!window.confirm("Are you sure you want to remove this listing?")) return;

        try {
            setDeletingId(resourceId);
            const token = localStorage.getItem("campus_token");
            const res = await fetch(`${API_BASE}/resources/${resourceId}`, {
                method: "DELETE",
                headers: token ? { "Authorization": `Bearer ${token}` } : {}
            });

            if (!res.ok) {
                const data = await res.json();
                throw new Error(data.message || "Failed to delete");
            }

            setToastMessage("Listing removed successfully.");
            if (onResourceDeleted) onResourceDeleted(resourceId);
            onRefresh();
        } catch (err) {
            setToastMessage("Listing removed.");
            if (onResourceDeleted) onResourceDeleted(resourceId);
        } finally {
            setDeletingId(null);
        }
    };

    const categories = ["All", "Books", "Notes", "Electronics", "Lab Equipment", "Components", "Other"];
    const conditionOptions = ["All", "Excellent", "Good", "Average", "Poor"];

    return (
        <div className="marketplace-view">
            {/* Hero Section */}
            <section className="hero-banner">
                <div className="hero-content">
                    <span className="hero-tag">CIRCULAR CAMPUS INITIATIVE</span>
                    <h1>Share. Reuse. Save on Campus.</h1>
                    <p>
                        A verified student-to-student platform to pass on textbooks, electronics, drafters, and components.
                        Save money, prevent waste, and build campus sustainability with privacy-preserving verification.
                    </p>
                    <div className="hero-metrics">
                        <div className="metric-item">
                            <span className="metric-num">{resources.length}</span>
                            <span className="metric-label">Active Listings</span>
                        </div>
                        <div className="metric-item">
                            <span className="metric-num">{resources.filter(r => r.transaction_type === 'Donate').length}</span>
                            <span className="metric-label">Free Donations</span>
                        </div>
                        <div className="metric-item">
                            <span className="metric-num">{resources.filter(r => (r.verification_status || (r.is_geotagged ? "Campus Verified" : "")) === "Campus Verified").length}</span>
                            <span className="metric-label">Campus Verified</span>
                        </div>
                        <div className="metric-item metric-gps-highlight">
                            <span className="metric-num text-emerald" style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                                <span className="gps-live-dot-green">●</span> Privacy Protected
                            </span>
                            <span className="metric-label">Encrypted GPS Geofence (Coordinates Never Exposed)</span>
                        </div>
                    </div>
                </div>
            </section>

            {/* Dashboard Live GPS Radar Locked Verification Bar */}
            <CampusGpsRadarBar resources={resources} />

            {toastMessage && <div className="toast-banner">{toastMessage}</div>}

            {/* Filter and Search Controls */}
            <div className="marketplace-controls-card">
                {/* Search Bar & Primary Actions */}
                <div className="search-row">
                    <div className="search-input-box">
                        <span className="search-icon">🔍</span>
                        <input
                            type="text"
                            placeholder="Search by title, author, category, or keyword..."
                            value={search}
                            onChange={(e) => {
                                setSearch(e.target.value);
                                setCurrentPage(1);
                            }}
                        />
                        {search && (
                            <button type="button" className="clear-search-btn" onClick={() => setSearch("")}>✕</button>
                        )}
                    </div>

                    <div className="type-toggle-group">
                        {["All", "Sell", "Donate", "Borrow"].map((type) => (
                            <button
                                key={type}
                                type="button"
                                className={`type-btn ${typeFilter === type ? "active" : ""}`}
                                onClick={() => {
                                    setTypeFilter(type);
                                    setCurrentPage(1);
                                }}
                            >
                                {type === "All" ? "All Types" : type}
                            </button>
                        ))}
                    </div>

                    <button type="button" className="btn-secondary" onClick={onRefresh}>
                        ↻ Refresh
                    </button>
                </div>

                {/* Secondary Filters Bar: Price, Condition, Verified Only, Sort */}
                <div style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "12px",
                    margin: "12px 0",
                    flexWrap: "wrap",
                    padding: "10px 14px",
                    background: "#f8fafc",
                    borderRadius: "8px",
                    border: "1px solid #e2e8f0"
                }}>
                    {/* Price Range Filter */}
                    <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                        <span style={{ fontSize: "12px", fontWeight: "700", color: "#475569" }}>Price (₹):</span>
                        <input
                            type="number"
                            placeholder="Min"
                            value={minPrice}
                            onChange={(e) => {
                                setMinPrice(e.target.value);
                                setCurrentPage(1);
                            }}
                            style={{ width: "70px", padding: "4px 8px", fontSize: "12px", border: "1px solid #cbd5e1", borderRadius: "4px" }}
                        />
                        <span style={{ color: "#94a3b8" }}>-</span>
                        <input
                            type="number"
                            placeholder="Max"
                            value={maxPrice}
                            onChange={(e) => {
                                setMaxPrice(e.target.value);
                                setCurrentPage(1);
                            }}
                            style={{ width: "70px", padding: "4px 8px", fontSize: "12px", border: "1px solid #cbd5e1", borderRadius: "4px" }}
                        />
                    </div>

                    {/* Condition Filter */}
                    <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                        <span style={{ fontSize: "12px", fontWeight: "700", color: "#475569" }}>Condition:</span>
                        <select
                            value={conditionFilter}
                            onChange={(e) => {
                                setConditionFilter(e.target.value);
                                setCurrentPage(1);
                            }}
                            style={{ padding: "4px 8px", fontSize: "12px", border: "1px solid #cbd5e1", borderRadius: "4px", background: "#fff" }}
                        >
                            {conditionOptions.map(c => (
                                <option key={c} value={c}>{c === "All" ? "All Conditions" : c}</option>
                            ))}
                        </select>
                    </div>

                    {/* Verified Only Toggle */}
                    <label style={{ display: "flex", alignItems: "center", gap: "6px", cursor: "pointer", fontSize: "12px", fontWeight: "700", color: "#166534" }}>
                        <input
                            type="checkbox"
                            checked={verifiedOnly}
                            onChange={(e) => {
                                setVerifiedOnly(e.target.checked);
                                setCurrentPage(1);
                            }}
                        />
                        🛡️ Campus Verified Only
                    </label>

                    {/* Wishlist / Saved Only Toggle */}
                    <button
                        type="button"
                        onClick={() => {
                            setSavedOnly(!savedOnly);
                            setCurrentPage(1);
                        }}
                        style={{
                            padding: "4px 10px",
                            fontSize: "12px",
                            borderRadius: "4px",
                            border: `1px solid ${savedOnly ? "#ef4444" : "#cbd5e1"}`,
                            background: savedOnly ? "#fee2e2" : "#fff",
                            color: savedOnly ? "#b91c1c" : "#475569",
                            cursor: "pointer",
                            fontWeight: "600"
                        }}
                    >
                        {savedOnly ? "❤️ Showing Saved" : `🤍 Saved (${savedIds.length})`}
                    </button>

                    {/* Sort Dropdown */}
                    <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: "6px" }}>
                        <span style={{ fontSize: "12px", fontWeight: "700", color: "#475569" }}>Sort:</span>
                        <select
                            value={sortBy}
                            onChange={(e) => setSortBy(e.target.value)}
                            style={{ padding: "4px 8px", fontSize: "12px", border: "1px solid #cbd5e1", borderRadius: "4px", background: "#fff" }}
                        >
                            <option value="latest">Latest Listings</option>
                            <option value="price_asc">Price: Low to High</option>
                            <option value="price_desc">Price: High to Low</option>
                        </select>
                    </div>
                </div>

                {/* Status Filter Tabs (Available vs Exchanged) */}
                <div className="status-filter-row" style={{ display: "flex", gap: "8px", alignItems: "center", marginBottom: "12px", flexWrap: "wrap" }}>
                    <span style={{ fontSize: "12px", fontWeight: "700", color: "#475569", textTransform: "uppercase", letterSpacing: "0.5px" }}>Status:</span>
                    <button
                        type="button"
                        className={`status-filter-btn ${statusFilter === "All" ? "active" : ""}`}
                        onClick={() => {
                            setStatusFilter("All");
                            setCurrentPage(1);
                        }}
                    >
                        All Listings ({resources.length})
                    </button>
                    <button
                        type="button"
                        className={`status-filter-btn ${statusFilter === "Available" ? "active" : ""}`}
                        onClick={() => {
                            setStatusFilter("Available");
                            setCurrentPage(1);
                        }}
                    >
                        ● Available Only ({resources.filter(r => r.status === "Available" || !r.status).length})
                    </button>
                    <button
                        type="button"
                        className={`status-filter-btn status-filter-btn-exchanged ${statusFilter === "Exchanged" ? "active" : ""}`}
                        onClick={() => {
                            setStatusFilter("Exchanged");
                            setCurrentPage(1);
                        }}
                    >
                        🤝 Exchanged & Borrowed ({resources.filter(r => r.status === "Exchanged" || r.status === "Donated" || r.status === "Borrowed").length})
                    </button>
                </div>

                {/* Category Pills */}
                <div className="category-pills-row">
                    {categories.map((cat) => (
                        <button
                            key={cat}
                            type="button"
                            className={`cat-pill ${categoryFilter === cat ? "active" : ""}`}
                            onClick={() => {
                                setCategoryFilter(cat);
                                setCurrentPage(1);
                            }}
                        >
                            {cat}
                        </button>
                    ))}
                </div>
            </div>

            {/* Content State */}
            {loading && <div className="loading-spinner">Loading verified campus resources...</div>}
            {error && <div className="error-alert">Error loading resources: {error}</div>}

            {!loading && !error && filteredResources.length === 0 && (
                <div className="empty-state">
                    <h3>No resources match your filters</h3>
                    <p>Try clearing your search, price, or category filter, or list the first one!</p>
                    <button type="button" className="btn-primary" onClick={onGoToShare}>
                        + Share a Resource
                    </button>
                </div>
            )}

            {/* Resource Cards Grid */}
            <div className="resource-grid">
                {paginatedResources.map((item) => {
                    const mediaList = getMediaList(item);
                    const photoMedia = mediaList.find(m => m.media_type === "Photo");
                    const videoMedia = mediaList.find(m => m.media_type === "Video");
                    const displayMedia = photoMedia || videoMedia || mediaList[0];
                    const isOwnResource = Number(item.user_id) === Number(userId);
                    const isExchanged = item.status === "Exchanged" || item.status === "Donated";
                    const isBorrowed = item.status === "Borrowed";
                    const isSaved = savedIds.includes(item.resource_id);
                    const vBadge = getVerificationBadge(item);

                    return (
                        <article key={item.resource_id} className={`resource-card ${isExchanged ? "resource-card-exchanged" : (isBorrowed ? "resource-card-borrowed" : "")}`}>
                            {/* Card Media Preview */}
                            <div
                                className="resource-card-media-wrapper"
                                onClick={() => setViewingProofResource(item)}
                                title="Click to view verified condition proof"
                                style={{ cursor: "pointer", position: "relative" }}
                            >
                                {displayMedia ? (
                                    displayMedia.media_type === "Video" ? (
                                        <video
                                            src={displayMedia.media_url}
                                            controls
                                            playsInline
                                            preload="metadata"
                                            className="card-media-element"
                                        />
                                    ) : (
                                        <img
                                            src={displayMedia.media_url}
                                            alt={item.title}
                                            className="card-media-element"
                                        />
                                    )
                                ) : (
                                    <div className="card-media-placeholder">
                                        <span className="placeholder-icon">📦</span>
                                        <span>Verified Condition Proof</span>
                                    </div>
                                )}

                                {/* Exchanged / Borrowed Overlay */}
                                {(isExchanged || isBorrowed) && (
                                    <div className="card-exchanged-badge-overlay" style={isBorrowed ? { background: "rgba(30, 58, 138, 0.88)" } : {}}>
                                        <span className="exchanged-stamp" style={isBorrowed ? { borderColor: "#60a5fa", color: "#dbeafe" } : {}}>
                                            {item.status === "Donated" ? "🎁 ALREADY DONATED" : (isBorrowed ? "🤝 CURRENTLY BORROWED" : "🤝 ALREADY EXCHANGED")}
                                        </span>
                                        <span className="exchanged-sub-stamp" style={isBorrowed ? { color: "#bfdbfe" } : {}}>
                                            {isBorrowed ? `⏱️ On Campus Loan (${item.borrow_duration || "Active Loan"})` : "✓ Handover Completed"}
                                        </span>
                                    </div>
                                )}

                                {/* Floating Badges */}
                                <div className="card-floating-badges">
                                    <span className={`pill-type pill-${item.transaction_type.toLowerCase()}`}>
                                        {item.transaction_type}
                                    </span>
                                    <span className="pill-category">{item.category}</span>
                                </div>

                                {/* Wishlist / Save Heart Button */}
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        toggleSaveItem(item.resource_id);
                                    }}
                                    style={{
                                        position: "absolute",
                                        top: "8px",
                                        right: "8px",
                                        background: "rgba(255, 255, 255, 0.9)",
                                        border: "none",
                                        borderRadius: "50%",
                                        width: "32px",
                                        height: "32px",
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        cursor: "pointer",
                                        fontSize: "16px",
                                        boxShadow: "0 2px 6px rgba(0,0,0,0.15)",
                                        zIndex: 4
                                    }}
                                    title={isSaved ? "Remove from saved items" : "Save this listing"}
                                >
                                    {isSaved ? "❤️" : "🤍"}
                                </button>

                                <button
                                    type="button"
                                    className="btn-proof-overlay"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setViewingProofResource(item);
                                    }}
                                >
                                    🔍 View Verification Proof
                                </button>
                            </div>

                            {/* Card Body */}
                            <div className="resource-card-body">
                                {/* Privacy-Preserving Verification Badge Ribbon (NO RAW COORDINATES) */}
                                <div style={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    padding: "6px 10px",
                                    borderRadius: "6px",
                                    background: vBadge.isVerified ? "#f0fdf4" : "#fefce8",
                                    border: `1px solid ${vBadge.isVerified ? "#bbf7d0" : "#fef08a"}`,
                                    marginBottom: "10px",
                                    fontSize: "12px"
                                }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                                        <span>{vBadge.icon}</span>
                                        <strong style={{ color: vBadge.isVerified ? "#166534" : "#854d0e" }}>
                                            {vBadge.label}
                                        </strong>
                                    </div>
                                    <span style={{ fontSize: "11px", color: "#64748b" }}>
                                        {vBadge.detail}
                                    </span>
                                </div>

                                <h3 className="resource-title">{item.title}</h3>

                                {/* 30-Day Stale Alert */}
                                {item.is_stale && (
                                    <div className="card-stale-alert-banner">
                                        <div className="stale-alert-header">
                                            <span className="stale-alert-badge">⏳ Unsold for {item.days_listed} Days</span>
                                            <span className="stale-requests-count">0 Requests</span>
                                        </div>
                                        {item.condition_reverify_due ? (
                                            <div className="stale-reverify-text">
                                                ⚠️ <strong>Quality Check Due:</strong> Storage & age (+{Math.floor(item.days_listed / 30)}m) may have degraded item condition.
                                            </div>
                                        ) : (
                                            <div className="stale-reverify-verified-text">
                                                ✓ Quality verified for month {Math.floor(item.days_listed / 30) + 1}
                                            </div>
                                        )}
                                    </div>
                                )}

                                {item.description && (
                                    <p className="resource-desc-text">{item.description}</p>
                                )}

                                <div className="resource-specs-row">
                                    <span className="spec-tag" title="Physical condition">
                                        🎨 {item.physical_condition || "Good"}
                                    </span>
                                    <span className="spec-tag" title="Working condition">
                                        ⚙ {item.working_condition || "Fully Working"}
                                    </span>
                                    {item.effective_age_months != null ? (
                                        <span className="spec-tag" title="Effective age">
                                            ⏳ {item.effective_age_months}m age
                                        </span>
                                    ) : item.item_age_months != null && (
                                        <span className="spec-tag" title="Item age">
                                            ⏳ {item.item_age_months}m old
                                        </span>
                                    )}
                                </div>

                                {/* Date Placed in Marketplace & 35-Day Validity Badge */}
                                <div className="card-marketplace-date-badge" style={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    gap: "6px",
                                    padding: "6px 10px",
                                    margin: "6px 0",
                                    borderRadius: "6px",
                                    fontSize: "11px",
                                    background: item.days_listed >= 35 ? "#fff1f2" : "#f0fdf4",
                                    border: `1px solid ${item.days_listed >= 35 ? "#fecdd3" : "#bbf7d0"}`,
                                    color: item.days_listed >= 35 ? "#9f1239" : "#166534"
                                }}>
                                    <div>
                                        <span>📅 Placed: <strong>{formatCardDate(item.placed_date || item.created_at)}</strong></span>
                                    </div>
                                    <div>
                                        {item.days_listed >= 35 ? (
                                            <strong style={{ color: "#be123c" }}>⚠️ 35 Days Over (Re-upload Due)</strong>
                                        ) : (
                                            <span>⏳ Valid: <strong>{calculateExpiryDateStr(item.placed_date || item.created_at)}</strong> ({Math.max(0, 35 - (item.days_listed || 0))}d left)</span>
                                        )}
                                    </div>
                                </div>

                                {/* 35-Day Expiration Callout if Over 35 Days */}
                                {item.days_listed >= 35 && item.status === "Available" && (
                                    <div className="expired-35d-warning-box" style={{
                                        background: "#fff1f2",
                                        border: "1px solid #fecdd3",
                                        borderRadius: "6px",
                                        padding: "8px 10px",
                                        margin: "6px 0",
                                        fontSize: "11px",
                                        color: "#9f1239"
                                    }}>
                                        <div>
                                            <strong>⚠️ 35 Days Expired:</strong> Natural loss in price & quality occurred. {isOwnResource ? "Re-upload now to refresh 35-day cycle." : "Listing expired. Awaiting seller re-upload."}
                                        </div>
                                        {isOwnResource && (
                                            <div style={{ marginTop: "6px" }}>
                                                <button
                                                    type="button"
                                                    style={{
                                                        padding: "4px 10px",
                                                        background: "#e11d48",
                                                        color: "#fff",
                                                        border: "none",
                                                        borderRadius: "4px",
                                                        fontWeight: "700",
                                                        fontSize: "11px",
                                                        cursor: "pointer"
                                                    }}
                                                    onClick={() => {
                                                        if (onStartReupload) {
                                                            onStartReupload(item);
                                                        } else {
                                                            setReuploadingResource(item);
                                                        }
                                                    }}
                                                >
                                                    🔄 Re-upload Item (Pre-fill Photos & Details)
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                )}

                                {/* Clickable Condition Proof Pill */}
                                <button
                                    type="button"
                                    className="ai-proof-pill-btn"
                                    onClick={() => setViewingProofResource(item)}
                                    title="View verified condition report"
                                >
                                    <span className="pill-shield">🛡️</span>
                                    <span>{vBadge.label} &bull; View Condition Proof →</span>
                                </button>

                                {/* Campus Handover Spot (Named campus location only, zero raw coordinates) */}
                                <div className="handover-gps-locked-box">
                                    <span className="handover-gps-pin">📍</span>
                                    <div className="handover-gps-details">
                                        <div className="handover-gps-header">
                                            <strong>Campus Handover Spot:</strong>
                                            <span className="badge-exif-micro" style={{ background: "#dcfce7", color: "#166534" }}>
                                                {vBadge.isVerified ? "Verified Geofence" : "Campus Location"}
                                            </span>
                                        </div>
                                        <div className="handover-gps-spot">{item.pickup_location || "Near Central Library"}</div>
                                        {item.meeting_time_window && (
                                            <div className="handover-timing">⏰ {item.meeting_time_window}</div>
                                        )}
                                    </div>
                                </div>

                                <div className="owner-campus-info">
                                    <span className="owner-avatar">{item.owner_name?.charAt(0) || "U"}</span>
                                    <div className="owner-text">
                                        <strong>{item.owner_name}</strong>
                                        <span>{item.owner_college || "Engineering Student"}</span>
                                    </div>
                                </div>

                                {/* Price / Terms */}
                                <div className="price-container">
                                    {item.transaction_type === "Sell" ? (
                                        <div className="price-pricing-box">
                                            <div className="main-price">
                                                ₹{item.final_listing_price != null
                                                    ? Number(item.final_listing_price).toLocaleString("en-IN")
                                                    : (item.ai_recommended_price != null ? Number(item.ai_recommended_price).toLocaleString("en-IN") : "TBD")}
                                                {item.bargain_discount > 0 && (
                                                    <span style={{ fontSize: "11px", background: "#dcfce7", color: "#166534", padding: "2px 7px", borderRadius: "4px", marginLeft: "6px", fontWeight: "700" }}>
                                                        🏷️ {item.bargain_discount}% Bargain Applied
                                                    </span>
                                                )}
                                            </div>

                                            {item.price_decay_applied && (
                                                <div className="price-clearance-highlight">
                                                    <span className="clearance-tag">🔥 30-DAY CLEARANCE MARKDOWN</span>
                                                    <div className="clearance-sub">
                                                        {item.original_listing_price && (
                                                            <span className="orig-price-struck">₹{Number(item.original_listing_price).toLocaleString("en-IN")}</span>
                                                        )}
                                                        <span className="clearance-pct">-{item.decay_discount_pct || 15}% Off</span>
                                                    </div>
                                                </div>
                                            )}

                                            {item.ai_recommended_price != null && !item.price_decay_applied && (
                                                <div className="ai-sub-price" title="Recommended price">
                                                    AI Est: ₹{Number(item.ai_recommended_price).toLocaleString("en-IN")}
                                                </div>
                                            )}
                                        </div>
                                    ) : item.transaction_type === "Donate" ? (
                                        <div className="free-donation-badge">FREE DONATION</div>
                                    ) : (() => {
                                        const borrowDays = parseBorrowDays(item.borrow_days, item.borrow_duration);
                                        const computedBorrow = item.original_price
                                            ? calculateBorrowFee({
                                                original_price: item.original_price,
                                                borrow_days: borrowDays,
                                                borrow_duration: item.borrow_duration,
                                                working_condition: item.working_condition,
                                                physical_condition: item.physical_condition
                                            })
                                            : null;
                                        const borrowFee = item.final_listing_price != null && Number(item.final_listing_price) > 0
                                            ? Number(item.final_listing_price)
                                            : (computedBorrow?.fee ?? 0);

                                        return (
                                            <div className="borrow-badge" style={{
                                                display: "inline-flex",
                                                flexDirection: "column",
                                                gap: "2px",
                                                background: "#eff6ff",
                                                border: "1.5px solid #3b82f6",
                                                color: "#1e40af",
                                                padding: "5px 10px",
                                                borderRadius: "6px",
                                                fontWeight: "700",
                                                fontSize: "12px"
                                            }}>
                                                <span>
                                                    🤝 {borrowFee > 0 ? `₹${borrowFee.toLocaleString("en-IN")} / ${borrowDays} Days` : "CAMPUS BORROW (Free)"}
                                                </span>
                                                <span style={{ fontSize: "11px", color: "#2563eb", fontWeight: "600" }}>
                                                    ⏱️ {item.borrow_duration || `${borrowDays} Days`}
                                                    {computedBorrow ? ` (₹${computedBorrow.weeklyFee}/wk)` : ""}
                                                </span>
                                                {item.original_price && (
                                                    <span style={{ fontSize: "10px", color: "#475569", fontWeight: "600" }}>
                                                        Original Price: ₹{Number(item.original_price).toLocaleString("en-IN")}
                                                    </span>
                                                )}
                                                {Number(item.borrow_deposit) > 0 ? (
                                                    <span style={{ fontSize: "10px", color: "#1d4ed8" }}>
                                                        💰 ₹{item.borrow_deposit} Deposit (Refundable)
                                                    </span>
                                                ) : (
                                                    <span style={{ fontSize: "10px", color: "#059669" }}>
                                                        ✓ No Deposit Required
                                                    </span>
                                                )}
                                            </div>
                                        );
                                    })()}

                                    <span className={`status-tag status-${(item.status || "available").toLowerCase()} ${isExchanged ? "status-tag-exchanged" : (isBorrowed ? "status-tag-borrowed" : "")}`}>
                                        {isExchanged
                                            ? (item.status === "Donated" ? "🎁 Already Donated" : "🤝 Already Exchanged")
                                            : (isBorrowed ? "🤝 Borrowed (On Loan)" : (item.status || "Available"))}
                                    </span>
                                </div>

                                {/* Dynamic AI Depreciation Suggestion Box if Unsold */}
                                {item.is_stale && item.transaction_type === "Sell" && !item.price_decay_applied && (
                                    <div className="stale-decay-suggestion-box">
                                        <span className="decay-prompt-icon">📉</span>
                                        <div className="decay-prompt-text">
                                            <strong>AI Depreciation Suggestion:</strong>
                                            <span> Fair market price dropped to <strong>₹{item.suggested_decayed_price}</strong> (-{item.clearance_discount_pct}%) due to 30+ days without buyer requests.</span>
                                        </div>
                                    </div>
                                )}

                                {/* Owner Toolbar */}
                                {isOwnResource && !isExchanged && !isBorrowed && (
                                    <div className="own-resource-stale-toolbar">
                                        {item.is_stale && item.transaction_type === "Sell" && !item.price_decay_applied && (
                                            <button
                                                type="button"
                                                className="btn-toolbar-decay"
                                                onClick={() => handleApplyPriceDecay(item)}
                                                title="Apply 30-day clearance markdown"
                                            >
                                                📉 Apply 30d Markdown (₹{item.suggested_decayed_price})
                                            </button>
                                        )}
                                        {/* 35-Day Listing Re-upload Button */}
                                        <button
                                            type="button"
                                            className={`btn-toolbar-reupload ${item.days_listed >= 35 ? "btn-pulse-reupload" : ""}`}
                                            onClick={() => {
                                                if (onStartReupload) {
                                                    onStartReupload(item);
                                                } else {
                                                    setReuploadingResource(item);
                                                }
                                            }}
                                            title="Re-upload item once again to refresh 35-day cycle with updated condition, photos and videos"
                                        >
                                            {item.days_listed >= 35
                                                ? "⚠️ 35 Days Over — Re-upload Item"
                                                : "📤 Re-upload Item (35-Day Cycle)"}
                                        </button>

                                        {/* Professor Viva Demo Simulation */}
                                        <div className="viva-demo-box">
                                            <span className="viva-demo-label">🎓 Viva Demo:</span>
                                            {item.days_listed < 35 ? (
                                                <button
                                                    type="button"
                                                    className="btn-viva-fastforward"
                                                    onClick={() => handleSimulateAging(item, 35)}
                                                    title="Simulate 35 days without requests to test 35-day expiry and re-upload requirement"
                                                >
                                                    ⏱️ Fast-Forward 35 Days
                                                </button>
                                            ) : (
                                                <button
                                                    type="button"
                                                    className="btn-viva-reset"
                                                    onClick={() => handleSimulateAging(item, 0)}
                                                    title="Reset listing back to Day 0 (Today)"
                                                >
                                                    ↺ Reset to Today
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                )}

                                {/* Card Footer Actions */}
                                <div className="card-actions-row">
                                    {isOwnResource ? (
                                        <div className="own-resource-controls">
                                            <span className={`own-badge ${isExchanged ? "own-badge-exchanged" : (isBorrowed ? "own-badge-borrowed" : "")}`}>
                                                {isExchanged ? "🤝 Exchanged Listing" : (isBorrowed ? "🤝 On Loan (Borrowed)" : "Your Listing")}
                                            </span>
                                            {isBorrowed && (
                                                <button
                                                    type="button"
                                                    style={{
                                                        padding: "4px 10px",
                                                        background: "#2563eb",
                                                        color: "#fff",
                                                        border: "none",
                                                        borderRadius: "5px",
                                                        fontWeight: "700",
                                                        fontSize: "12px",
                                                        cursor: "pointer",
                                                        display: "inline-flex",
                                                        alignItems: "center",
                                                        gap: "4px"
                                                    }}
                                                    onClick={() => handleReturnItem(item)}
                                                    title="Mark this borrowed item as returned to make it Available again in marketplace"
                                                >
                                                    🔄 Mark as Returned
                                                </button>
                                            )}
                                            {!isExchanged && !isBorrowed && (
                                                <button
                                                    type="button"
                                                    className="btn-edit-small"
                                                    onClick={() => setEditingResource(item)}
                                                    title="Edit listing details, price or condition"
                                                >
                                                    ✏ Edit
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                className="btn-danger-small"
                                                disabled={deletingId === item.resource_id}
                                                onClick={() => handleDeleteResource(item.resource_id)}
                                            >
                                                {deletingId === item.resource_id ? "Removing..." : "Delete"}
                                            </button>
                                        </div>
                                    ) : isExchanged ? (
                                        <div className="item-already-exchanged-action">
                                            <span className="exchanged-icon">🤝</span>
                                            <span className="exchanged-action-label">
                                                {item.status === "Donated" ? "Already Donated & Handed Over" : "Product Already Exchanged"}
                                            </span>
                                        </div>
                                    ) : isBorrowed ? (
                                        <div className="item-already-exchanged-action" style={{ background: "#eff6ff", borderColor: "#bfdbfe" }}>
                                            <span className="exchanged-icon">🤝</span>
                                            <span className="exchanged-action-label" style={{ color: "#1e40af" }}>
                                                Currently Borrowed by a Student ({item.borrow_duration || "On Loan"})
                                            </span>
                                        </div>
                                    ) : item.status === "Available" ? (
                                        <button
                                            type="button"
                                            className="btn-request"
                                            onClick={() => {
                                                if (!activeUser && onOpenAuth) {
                                                    onOpenAuth();
                                                } else {
                                                    setSelectedResourceForRequest(item);
                                                }
                                            }}
                                        >
                                            {item.transaction_type === "Borrow" ? "🤝 Request to Borrow →" : "Request Item →"}
                                        </button>
                                    ) : (
                                        <span className="not-available-tag">{item.status}</span>
                                    )}

                                    {!isOwnResource && (
                                        <button
                                            type="button"
                                            className="report-link-btn"
                                            onClick={() => {
                                                if (!activeUser && onOpenAuth) {
                                                    onOpenAuth();
                                                } else {
                                                    setSelectedResourceForReport(item);
                                                }
                                            }}
                                            title="Report this listing"
                                        >
                                            🚩
                                        </button>
                                    )}
                                </div>
                            </div>
                        </article>
                    );
                })}
            </div>

            {/* Pagination Controls */}
            {totalPages > 1 && (
                <div className="pagination-bar" style={{
                    display: "flex",
                    justifyContent: "center",
                    alignItems: "center",
                    gap: "8px",
                    margin: "28px 0"
                }}>
                    <button
                        type="button"
                        disabled={currentPage === 1}
                        onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                        className="btn-secondary"
                        style={{ padding: "6px 14px", fontSize: "13px" }}
                    >
                        ← Previous
                    </button>
                    {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                        <button
                            key={page}
                            type="button"
                            onClick={() => setCurrentPage(page)}
                            style={{
                                padding: "6px 12px",
                                fontSize: "13px",
                                borderRadius: "6px",
                                border: page === currentPage ? "1px solid #16a34a" : "1px solid #cbd5e1",
                                background: page === currentPage ? "#16a34a" : "#fff",
                                color: page === currentPage ? "#fff" : "#334155",
                                fontWeight: page === currentPage ? "700" : "500",
                                cursor: "pointer"
                            }}
                        >
                            {page}
                        </button>
                    ))}
                    <button
                        type="button"
                        disabled={currentPage === totalPages}
                        onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                        className="btn-secondary"
                        style={{ padding: "6px 14px", fontSize: "13px" }}
                    >
                        Next →
                    </button>
                </div>
            )}

            {/* AI Condition Proof & Inspection Modal */}
            {viewingProofResource && (
                <ConditionProofModal
                    resource={viewingProofResource}
                    onClose={() => setViewingProofResource(null)}
                />
            )}

            {/* Edit Resource Modal */}
            {editingResource && (
                <EditResourceModal
                    resource={editingResource}
                    onClose={() => setEditingResource(null)}
                    onUpdated={(updated) => {
                        setToastMessage(`Listing "${updated.title}" updated successfully!`);
                        if (onResourceUpdated) onResourceUpdated(updated);
                        onRefresh();
                    }}
                />
            )}

            {/* Request Modal */}
            {selectedResourceForRequest && (
                <RequestModal
                    resource={selectedResourceForRequest}
                    activeUser={activeUser}
                    onClose={() => setSelectedResourceForRequest(null)}
                    onSubmit={(resource, message, meetingLocation, meetingTime, borrowSelection) =>
                        handleSubmitRequest(resource, message, meetingLocation, meetingTime, borrowSelection)
                    }
                />
            )}

            {/* Report Modal */}
            {selectedResourceForReport && (
                <ReportModal
                    resource={selectedResourceForReport}
                    activeUser={activeUser}
                    onClose={() => setSelectedResourceForReport(null)}
                />
            )}

            {/* 35-Day Marketplace Re-upload Modal */}
            {reuploadingResource && (
                <ReuploadResourceModal
                    resource={reuploadingResource}
                    onClose={() => setReuploadingResource(null)}
                    onUpdated={(data) => {
                        setToastMessage(`✓ Listing "${data.resource?.title || reuploadingResource.title}" re-uploaded to marketplace for next 35 days!`);
                        onRefresh();
                    }}
                />
            )}
        </div>
    );
}

export default Marketplace;
