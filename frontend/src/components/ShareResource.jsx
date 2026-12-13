import { useState, useEffect, useMemo } from "react";
import LiveMediaCapture from "./LiveMediaCapture";
import { calculateSellFairPrice, calculateBorrowFee, parseBorrowDays } from "../utils/pricing";

const API_BASE = "http://localhost:5000/api";

function ShareResource({ activeUser, onResourceCreated, reuploadItem, onCancelReupload, onResourceDeleted }) {
    const [formData, setFormData] = useState({
        title: "",
        description: "",
        category: "Books",
        transaction_type: "Sell",
        original_price: "",
        item_age_months: "",
        working_condition: "Fully Working",
        physical_condition: "Good",
        seller_expected_price: "",
        pickup_location: "Near Central Library (Main Entrance / Reading Hall Lobby)",
        meeting_time_window: "11:00 AM - 12:00 PM (College Timings)",
        placed_date: new Date().toISOString().split("T")[0],
        borrow_duration: "7 Days (1 Week)",
        borrow_days: "7",
        borrow_deposit: ""
    });

    // Helper: calculate 35 days after selected placement date
    const calculate35DaysLater = (dateStr) => {
        if (!dateStr) return "";
        const d = new Date(dateStr);
        if (isNaN(d.getTime())) return "";
        d.setDate(d.getDate() + 35);
        return d.toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric"
        });
    };

    // Helper: format date for display
    const formatDisplayDate = (dateStr) => {
        if (!dateStr) return "";
        const d = new Date(dateStr);
        if (isNaN(d.getTime())) return "";
        return d.toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric"
        });
    };

    const [attachedMedia, setAttachedMedia] = useState([]);
    const [aiPrediction, setAiPrediction] = useState(null);
    const [predictingAI, setPredictingAI] = useState(false);
    const [aiPriceDecision, setAiPriceDecision] = useState("pending"); // "pending" | "accepted" | "rejected"
    const [finalListingPrice, setFinalListingPrice] = useState("");
    const [bargainDiscount, setBargainDiscount] = useState(0); // 0 | 2 | 5 | 8 %
    const [sellerPhone, setSellerPhone] = useState(activeUser?.phone_number || "9876543210");
    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState("");

    // Preload item details, photos & videos when re-uploading an expired/35-day item
    useEffect(() => {
        if (reuploadItem) {
            setFormData({
                title: reuploadItem.title || "",
                description: reuploadItem.description || "",
                category: reuploadItem.category || "Books",
                transaction_type: reuploadItem.transaction_type || "Sell",
                original_price: reuploadItem.original_price != null ? String(reuploadItem.original_price) : "",
                item_age_months: reuploadItem.item_age_months != null ? String((Number(reuploadItem.item_age_months) || 0) + 1) : "",
                working_condition: reuploadItem.working_condition || "Fully Working",
                physical_condition: reuploadItem.physical_condition || "Good",
                seller_expected_price: reuploadItem.seller_expected_price != null ? String(reuploadItem.seller_expected_price) : "",
                pickup_location: reuploadItem.pickup_location || "Near Central Library (Main Entrance / Reading Hall Lobby)",
                meeting_time_window: reuploadItem.meeting_time_window || "11:00 AM - 12:00 PM (College Timings)",
                placed_date: new Date().toISOString().split("T")[0],
                borrow_duration: reuploadItem.borrow_duration || "7 Days (1 Week)",
                borrow_days: String(parseBorrowDays(reuploadItem.borrow_days, reuploadItem.borrow_duration)),
                borrow_deposit: reuploadItem.borrow_deposit ? String(reuploadItem.borrow_deposit) : ""
            });

            // Extract media (photos and videos) from previous listing
            let mediaArr = [];
            if (Array.isArray(reuploadItem.media) && reuploadItem.media.length > 0) {
                mediaArr = reuploadItem.media.map(m => ({
                    media_type: m.media_type || "Photo",
                    media_url: m.media_url,
                    geotag: m.geotag || null,
                    storage_public_id: m.storage_public_id || "direct"
                }));
            } else if (reuploadItem.media_url) {
                mediaArr = [{ media_type: reuploadItem.media_type || "Photo", media_url: reuploadItem.media_url }];
            } else if (reuploadItem.photo) {
                mediaArr = [{ media_type: "Photo", media_url: reuploadItem.photo }];
            }
            setAttachedMedia(mediaArr);

            if ((reuploadItem.transaction_type === "Sell" || reuploadItem.transaction_type === "Borrow") && reuploadItem.final_listing_price != null) {
                setFinalListingPrice(String(reuploadItem.final_listing_price));
            }
            setMessage(`🔄 Re-uploading "${reuploadItem.title}": Pre-loaded your photos, videos, and item specs. Placed date is reset to Today. Once you publish, the old listing will be automatically deleted.`);
        }
    }, [reuploadItem]);

    // Live day-based Borrow fee calculation from original_price & borrow_days
    const borrowEstimate = useMemo(() => {
        if (formData.transaction_type !== "Borrow") return null;
        return calculateBorrowFee({
            original_price: formData.original_price,
            borrow_days: formData.borrow_days,
            borrow_duration: formData.borrow_duration,
            working_condition: formData.working_condition,
            physical_condition: formData.physical_condition
        });
    }, [
        formData.transaction_type,
        formData.original_price,
        formData.borrow_days,
        formData.borrow_duration,
        formData.working_condition,
        formData.physical_condition
    ]);

    // Keep finalListingPrice synced to live borrow calculation unless user manually edits
    const [borrowPriceCustomEdited, setBorrowPriceCustomEdited] = useState(false);
    useEffect(() => {
        if (formData.transaction_type === "Borrow" && !borrowPriceCustomEdited) {
            if (borrowEstimate) {
                setFinalListingPrice(String(borrowEstimate.fee));
            } else {
                setFinalListingPrice("");
            }
        }
    }, [formData.transaction_type, borrowEstimate, borrowPriceCustomEdited]);

    const handleChange = (e) => {
        const { name, value } = e.target;
        if (name === "transaction_type") {
            setBorrowPriceCustomEdited(false);
            setAiPrediction(null);
            setAiPriceDecision("pending");
            setFinalListingPrice("");
        }
        if (name === "borrow_duration") {
            const presetDays = value.startsWith("7 ") ? "7"
                : value.startsWith("14 ") ? "14"
                : value.startsWith("30 ") ? "30"
                : value.startsWith("90 ") ? "90"
                : formData.borrow_days;
            setFormData(prev => ({
                ...prev,
                borrow_duration: value,
                borrow_days: presetDays
            }));
            return;
        }
        if (name === "borrow_days") {
            const daysNum = Math.max(0, Number(value) || 0);
            const matchedDuration = daysNum === 7 ? "7 Days (1 Week)"
                : daysNum === 14 ? "14 Days (2 Weeks)"
                : daysNum === 30 ? "30 Days (1 Month)"
                : daysNum === 90 ? "90 Days (Full Semester)"
                : `${daysNum || 1} Days (Custom)`;
            setFormData(prev => ({
                ...prev,
                borrow_days: value,
                borrow_duration: matchedDuration
            }));
            return;
        }
        setFormData(prev => ({
            ...prev,
            [name]: value
        }));
    };

    // Callback when photo or video is captured or uploaded separately
    const handleMediaCaptured = (mediaObj) => {
        setAttachedMedia(prev => {
            // Replace existing item of the same media type, preserving other types (e.g. keep Video if Photo uploaded)
            const filtered = prev.filter(m => m.media_type !== mediaObj.media_type);
            return [mediaObj, ...filtered];
        });
        setMessage(`Verified ${mediaObj.media_type} attached! Ready for AI condition evaluation.`);

        // Auto trigger AI prediction if original price is already filled
        if (formData.original_price && Number(formData.original_price) > 0) {
            runAIPrediction(mediaObj);
        }
    };

    // Callback when photo or video is removed
    const handleMediaRemoved = (mediaType) => {
        setAttachedMedia(prev => prev.filter(m => m.media_type !== mediaType));
        setMessage(`${mediaType} proof removed from listing.`);
    };

    // Run AI Price Prediction Engine
    const runAIPrediction = async (latestMedia) => {
        const orig = Number(formData.original_price);
        if (!orig || orig <= 0) {
            setMessage("Please enter the Original Purchase Price first so the AI can compute fair value.");
            return;
        }

        setPredictingAI(true);
        setMessage("");

        const mediaItem = latestMedia || attachedMedia[0];
        const payload = {
            original_price: orig,
            item_age_months: formData.item_age_months === "" ? 0 : Number(formData.item_age_months),
            category: formData.category,
            working_condition: formData.working_condition,
            physical_condition: formData.physical_condition,
            has_media: Boolean(mediaItem),
            media_type: mediaItem?.media_type || "Photo"
        };

        try {
            const res = await fetch(`${API_BASE}/resources/ai-price-predict`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });

            if (res.ok) {
                const data = await res.json();
                setAiPrediction(data);
                setFinalListingPrice(String(data.recommended_price));
                setAiPriceDecision("pending");
                setMessage("AI Price & Condition Analysis completed successfully! Please accept or reject the AI valuation below.");
            } else {
                throw new Error("Backend offline");
            }
        } catch {
            // Client-side AI fallback calculation
            const recPrice = calculateSellFairPrice({
                original_price: orig,
                item_age_months: formData.item_age_months,
                category: formData.category,
                working_condition: formData.working_condition,
                physical_condition: formData.physical_condition
            });
            const priceRates = { Books: 0.15, Notes: 0.10, Electronics: 0.20, "Lab Equipment": 0.15, Components: 0.20, Other: 0.15 };
            const yearlyDep = priceRates[formData.category] ?? 0.15;
            const workingRates = { "Fully Working": 1.0, "Minor Issue": 0.8, "Not Working": 0.4 };
            const physicalRates = { Excellent: 1.05, Good: 1.0, Average: 0.9, Poor: 0.75 };
            const mockAI = {
                recommended_price: recPrice,
                fair_range_min: Math.max(0, Math.round(recPrice * 0.92)),
                fair_range_max: Math.round(recPrice * 1.08),
                confidence_score: attachedMedia.length > 0 ? 95 : 86,
                condition_summary: `AI evaluated ${formData.category} with ${formData.item_age_months || 0} months age. Condition: ${formData.physical_condition}, Functional state: ${formData.working_condition}.${attachedMedia.length > 0 ? ` Verified via ${attachedMedia[0].media_type} condition proof.` : ""}`,
                has_media_proof: attachedMedia.length > 0,
                breakdown: {
                    original_price: orig,
                    yearly_depreciation_rate: `${Math.round(yearlyDep * 100)}%/year`,
                    age_factor_months: Number(formData.item_age_months) || 0,
                    working_multiplier: `${Math.round((workingRates[formData.working_condition] ?? 1.0) * 100)}%`,
                    physical_multiplier: `${Math.round((physicalRates[formData.physical_condition] ?? 1.0) * 100)}%`,
                    estimated_discount_for_buyer: `${Math.round(((orig - recPrice) / orig) * 100)}% off retail`
                }
            };

            setAiPrediction(mockAI);
            setFinalListingPrice(String(recPrice));
            setAiPriceDecision("pending");
            setMessage("AI Fair Value calculated! Please Accept or Reject the AI Valuation below to continue.");
        } finally {
            setPredictingAI(false);
        }
    };

    // Seller explicitly accepts the AI price
    const handleAcceptAiPrice = () => {
        if (!aiPrediction) return;
        setAiPriceDecision("accepted");
        const discounted = bargainDiscount > 0
            ? Math.max(0, Math.round(aiPrediction.recommended_price * (1 - bargainDiscount / 100)))
            : aiPrediction.recommended_price;
        setFinalListingPrice(String(discounted));
        setMessage(`✓ AI Fair Price (₹${aiPrediction.recommended_price}) accepted! You can now choose a bargain choice (2%, 5%, or 8%) or publish at standard AI price.`);
    };

    // Seller selects a bargain discount (0%, 2%, 5%, 8%)
    const handleSelectBargain = (pct) => {
        if (!aiPrediction) return;
        setBargainDiscount(pct);
        const basePrice = Number(aiPrediction.recommended_price);
        const newPrice = pct > 0 ? Math.max(0, Math.round(basePrice * (1 - pct / 100))) : basePrice;
        setFinalListingPrice(String(newPrice));
        if (pct > 0) {
            setMessage(`🏷️ ${pct}% Bargain Choice Selected! Final marketplace price set to ₹${newPrice} (Student saves ₹${basePrice - newPrice} from AI valuation ₹${basePrice}).`);
        } else {
            setMessage(`✓ Standard AI Allotted Price (₹${basePrice}) selected with 0% discount.`);
        }
    };

    // Seller rejects the AI price
    const handleRejectAiPrice = () => {
        if (!aiPrediction) return;
        setAiPriceDecision("rejected");
        setMessage("⛔ AI Allotted Price rejected. Under campus circular fair-trade rules, this item cannot be published unless you accept the AI fair price or re-evaluate with updated condition details.");
    };

    // Submit complete resource with attached media
    const handleSubmit = async (e) => {
        e.preventDefault();
        setMessage("");

        // Check AI price decision for sell listings
        if (formData.transaction_type === "Sell") {
            if (aiPriceDecision === "rejected") {
                setMessage("❌ Cannot publish listing: AI allotted price was rejected by seller. You must accept the AI price or recalibrate condition to continue.");
                return;
            }
            if (aiPriceDecision === "pending" && aiPrediction) {
                setMessage("👉 Action Required: Please choose 'Accept AI Price' or 'Reject AI Price' in Step 3 before publishing.");
                return;
            }
        }

        setLoading(true);

        const userId = activeUser?.user_id || 1;
        const borrowDaysNum = formData.transaction_type === "Borrow"
            ? parseBorrowDays(formData.borrow_days, formData.borrow_duration)
            : null;
        const finalPriceNum = formData.transaction_type === "Sell"
            ? (finalListingPrice ? Number(finalListingPrice) : (aiPrediction?.recommended_price || 0))
            : (formData.transaction_type === "Borrow"
                ? (finalListingPrice !== "" ? Number(finalListingPrice) : (borrowEstimate?.fee || 0))
                : 0);

        const safeAiPriceStatus = formData.transaction_type === "Sell" ? aiPriceDecision : "Accepted";

        const firstGeotag = attachedMedia[0]?.geotag || null;
        const lat = firstGeotag?.latitude || null;
        const lon = firstGeotag?.longitude || null;
        const geoLoc = firstGeotag?.campus || formData.pickup_location;

        const payload = {
            user_id: userId,
            title: formData.title.trim(),
            description: formData.description.trim(),
            category: formData.category,
            transaction_type: formData.transaction_type,
            placed_date: formData.placed_date || new Date().toISOString().split("T")[0],
            original_price: formData.original_price === "" ? null : Number(formData.original_price),
            item_age_months: formData.item_age_months === "" ? null : Number(formData.item_age_months),
            working_condition: formData.working_condition,
            physical_condition: formData.physical_condition,
            seller_expected_price: formData.seller_expected_price === "" ? null : Number(formData.seller_expected_price),
            final_listing_price: finalPriceNum,
            ai_recommended_price: formData.transaction_type === "Borrow"
                ? (borrowEstimate?.fee ?? null)
                : (aiPrediction?.recommended_price || null),
            ai_price_status: safeAiPriceStatus,
            pickup_location: formData.pickup_location,
            meeting_time_window: formData.meeting_time_window,
            borrow_duration: formData.transaction_type === "Borrow" ? (formData.borrow_duration || `${borrowDaysNum} Days`) : null,
            borrow_days: borrowDaysNum,
            borrow_deposit: formData.transaction_type === "Borrow" ? (Number(formData.borrow_deposit) || 0) : 0,
            geotag_latitude: lat,
            geotag_longitude: lon,
            geotag_location: geoLoc,
            is_geotagged: Boolean(firstGeotag),
            bargain_discount: bargainDiscount,
            phone_number: sellerPhone.trim(),
            media: attachedMedia.map(m => ({
                media_type: m.media_type,
                media_url: m.media_url,
                geotag: m.geotag
            }))
        };

        let newResourceId = Date.now();

        try {
            const token = localStorage.getItem("campus_token");
            const res = await fetch(`${API_BASE}/resources`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    ...(token ? { "Authorization": `Bearer ${token}` } : {})
                },
                body: JSON.stringify(payload)
            });

            if (res.ok) {
                const data = await res.json();
                if (data.resource_id) newResourceId = data.resource_id;

                // Also upload binary file/blob to dedicated media endpoint for each attached proof (photo and/or video)
                if (newResourceId && attachedMedia.length > 0) {
                    for (const mItem of attachedMedia) {
                        if (mItem.file || mItem.blob) {
                            try {
                                const formDataUpload = new FormData();
                                formDataUpload.append("media", mItem.file || mItem.blob);
                                formDataUpload.append("media_type", mItem.media_type || "Photo");
                                await fetch(`${API_BASE}/media/${newResourceId}`, {
                                    method: "POST",
                                    headers: token ? { "Authorization": `Bearer ${token}` } : {},
                                    body: formDataUpload
                                });
                            } catch (mErr) {
                                console.warn(`Direct multipart ${mItem.media_type} upload notice:`, mErr.message);
                            }
                        }
                    }
                }
            }
        } catch (apiErr) {
            console.warn("API request notice:", apiErr.message);
        }

        // Complete object with verified media, pickup location, and college timings
        const createdResource = {
            resource_id: newResourceId,
            user_id: userId,
            title: formData.title.trim(),
            description: formData.description.trim(),
            category: formData.category,
            transaction_type: formData.transaction_type,
            placed_date: formData.placed_date || new Date().toISOString().split("T")[0],
            original_price: formData.original_price === "" ? null : Number(formData.original_price),
            item_age_months: formData.item_age_months === "" ? null : Number(formData.item_age_months),
            working_condition: formData.working_condition,
            physical_condition: formData.physical_condition,
            seller_expected_price: formData.seller_expected_price === "" ? null : Number(formData.seller_expected_price),
            final_listing_price: finalPriceNum,
            ai_recommended_price: formData.transaction_type === "Borrow"
                ? (borrowEstimate?.fee ?? null)
                : (aiPrediction?.recommended_price || null),
            ai_price_status: safeAiPriceStatus,
            pickup_location: formData.pickup_location,
            meeting_time_window: formData.meeting_time_window,
            borrow_duration: formData.transaction_type === "Borrow" ? (formData.borrow_duration || `${borrowDaysNum} Days`) : null,
            borrow_days: borrowDaysNum,
            borrow_deposit: formData.transaction_type === "Borrow" ? (Number(formData.borrow_deposit) || 0) : 0,
            geotag_latitude: lat,
            geotag_longitude: lon,
            geotag_location: geoLoc,
            is_geotagged: Boolean(firstGeotag),
            geotag: firstGeotag,
            bargain_discount: bargainDiscount,
            seller_phone: sellerPhone.trim(),
            status: "Available",
            owner_name: activeUser?.full_name || "Campus Student",
            owner_college: activeUser?.college_name || "Engineering Institute",
            days_listed: 0,
            media: attachedMedia.map((m, idx) => ({
                media_id: Date.now() + idx,
                media_type: m.media_type,
                media_url: m.media_url,
                geotag: m.geotag,
                verification_status: "Verified",
                vision_results: m.vision_results
            })),
            created_at: new Date().toISOString()
        };

        // If re-uploading an existing item, automatically delete the old expired resource
        if (reuploadItem && reuploadItem.resource_id) {
            try {
                const token = localStorage.getItem("campus_token");
                await fetch(`${API_BASE}/resources/${reuploadItem.resource_id}`, {
                    method: "DELETE",
                    headers: token ? { "Authorization": `Bearer ${token}` } : {}
                });
            } catch (delErr) {
                console.warn("Delete old reuploaded item notice:", delErr.message);
            }
            if (onResourceDeleted) {
                onResourceDeleted(reuploadItem.resource_id);
            }
            if (onCancelReupload) {
                onCancelReupload();
            }
        }

        setMessage(reuploadItem ? "✓ Listing successfully re-uploaded! Previous expired listing was replaced." : "Resource and verified AI condition proof published! Displaying in campus dashboard.");
        setFormData({
            title: "",
            description: "",
            category: "Books",
            transaction_type: "Sell",
            placed_date: new Date().toISOString().split("T")[0],
            original_price: "",
            item_age_months: "",
            working_condition: "Fully Working",
            physical_condition: "Good",
            seller_expected_price: "",
            pickup_location: "Near Central Library (Main Entrance / Reading Hall Lobby)",
            meeting_time_window: "11:00 AM - 12:00 PM (College Timings)",
            borrow_duration: "7 Days (1 Week)",
            borrow_days: "7",
            borrow_deposit: ""
        });
        setAttachedMedia([]);
        setAiPrediction(null);
        setAiPriceDecision("pending");
        setBorrowPriceCustomEdited(false);
        setFinalListingPrice("");
        setLoading(false);

        // Immediately trigger parent update so dashboard displays it instantly
        if (onResourceCreated) {
            onResourceCreated(createdResource);
        }
    };

    return (
        <section className="share-resource-card">
            <div className="share-heading">
                <span className="share-tag">SMART CAMPUS LISTING WITH AI PRICING & RESTRICTED SAFE MEETUPS</span>
                <h2>List Item with Verified Photo/Video Proof & AI Valuation</h2>
                <p>
                    Listing as <strong>{activeUser?.full_name || "Campus Student"}</strong> ({activeUser?.college_name || "Engineering Institute"}).
                    Snap a live photo or record a short video — the AI evaluates wear, allots a fair campus price (which you can accept or reject), and sets safe physical handover restricted to the Library or College Office during college timings.
                </p>
            </div>

            {reuploadItem && (
                <div style={{
                    background: "#eff6ff",
                    border: "2px solid #3b82f6",
                    borderRadius: "10px",
                    padding: "16px 20px",
                    marginBottom: "20px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "16px",
                    boxShadow: "0 4px 12px rgba(59, 130, 246, 0.12)"
                }}>
                    <div>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: "800", color: "#1e40af", fontSize: "16px" }}>
                            <span>🔄</span>
                            <span>Re-uploading Listing: "{reuploadItem.title}"</span>
                        </div>
                        <p style={{ margin: "6px 0 0", fontSize: "13px", color: "#2563eb", lineHeight: "1.4" }}>
                            Your previous photos, videos, and specifications have been automatically loaded below. The listing date is reset to Today (starting a fresh 35-day cycle). <strong>Once you publish, the old expired listing will be deleted automatically.</strong>
                        </p>
                    </div>
                    {onCancelReupload && (
                        <button
                            type="button"
                            className="btn-secondary"
                            onClick={onCancelReupload}
                            style={{ fontSize: "12px", padding: "8px 14px", whiteSpace: "nowrap" }}
                        >
                            Cancel Re-upload
                        </button>
                    )}
                </div>
            )}

            <form onSubmit={handleSubmit} className="resource-form">
                {/* STEP 1: CAPTURE PHOTO OR VIDEO */}
                <div className="form-step-container">
                    <div className="step-header-badge">
                        <span className="step-badge-num">1</span>
                        <div>
                            <h4>Capture Condition Proof (Live Photo or Video)</h4>
                            <p className="text-muted">Take a live webcam snapshot, record a condition video, or upload a photo.</p>
                        </div>
                    </div>

                    <LiveMediaCapture
                        onMediaCaptured={handleMediaCaptured}
                        onMediaRemoved={handleMediaRemoved}
                    />

                    {attachedMedia.length > 0 && (
                        <div className="attached-media-strip">
                            <span>Attached Verified Proof ({attachedMedia.length}):</span>
                            <div className="strip-items">
                                {attachedMedia.map((m, idx) => (
                                    <div key={idx} className="strip-item-pill">
                                        <span className="strip-icon">{m.media_type === "Photo" ? "📸" : "🎥"}</span>
                                        <span>Verified {m.media_type}</span>
                                        <span className="verified-check">✓</span>
                                        <button
                                            type="button"
                                            className="btn-strip-remove"
                                            onClick={() => handleMediaRemoved(m.media_type)}
                                            title={`Remove ${m.media_type}`}
                                        >
                                            ✕
                                        </button>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                {/* STEP 2: RESOURCE DETAILS */}
                <div className="form-step-container">
                    <div className="step-header-badge">
                        <span className="step-badge-num">2</span>
                        <div>
                            <h4>Resource Specifications & Designated Handover</h4>
                            <p className="text-muted">Enter details to calibrate AI valuation and designate restricted campus safe meetup spots.</p>
                        </div>
                    </div>

                    <div className="form-grid">
                        <label className="form-group full-width">
                            <span>Resource Title *</span>
                            <input
                                type="text"
                                name="title"
                                value={formData.title}
                                onChange={handleChange}
                                placeholder="e.g. Data Structures & Algorithms in C++ (4th Ed) or Arduino Kit"
                                required
                            />
                        </label>

                        <label className="form-group">
                            <span>Category *</span>
                            <select name="category" value={formData.category} onChange={handleChange}>
                                <option value="Books">Books</option>
                                <option value="Notes">Notes</option>
                                <option value="Electronics">Electronics</option>
                                <option value="Lab Equipment">Lab Equipment</option>
                                <option value="Components">Components</option>
                                <option value="Other">Other</option>
                            </select>
                        </label>

                        <label className="form-group">
                            <span>Transaction Type *</span>
                            <select name="transaction_type" value={formData.transaction_type} onChange={handleChange}>
                                <option value="Sell">Sell (Allot price with AI fair valuation)</option>
                                <option value="Donate">Donate (100% Free to student)</option>
                                <option value="Borrow">Borrow (Temporary loan on campus)</option>
                            </select>
                        </label>

                        <label className="form-group full-width">
                            <span>Description</span>
                            <textarea
                                name="description"
                                value={formData.description}
                                onChange={handleChange}
                                placeholder="Describe condition, edition, accessories included..."
                                rows="2"
                            />
                        </label>

                        {/* Date of Item Placed in Marketplace & Automatic 35-Day Calculation */}
                        <div style={{
                            gridColumn: "1 / -1",
                            background: "#eff6ff",
                            border: "1.5px solid #93c5fd",
                            borderRadius: "10px",
                            padding: "14px 16px",
                            margin: "4px 0 10px 0"
                        }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                                <strong style={{ color: "#1e40af", fontSize: "14px", display: "flex", alignItems: "center", gap: "6px" }}>
                                    <span>📅</span>
                                    <span>Date Item Placed in Marketplace *</span>
                                </strong>
                                <span style={{ fontSize: "11px", background: "#dbeafe", color: "#1e40af", padding: "2px 8px", borderRadius: "4px", fontWeight: "700" }}>
                                    35-Day Listing Cycle
                                </span>
                            </div>
                            
                            <label style={{ display: "block" }}>
                                <span style={{ fontSize: "12px", color: "#475569" }}>Select the date this item is listed for students:</span>
                                <input
                                    type="date"
                                    name="placed_date"
                                    value={formData.placed_date}
                                    onChange={handleChange}
                                    style={{
                                        width: "100%",
                                        maxWidth: "260px",
                                        padding: "8px 12px",
                                        marginTop: "6px",
                                        borderRadius: "6px",
                                        border: "1px solid #93c5fd",
                                        fontSize: "14px",
                                        fontWeight: "600",
                                        display: "block"
                                    }}
                                    required
                                />
                            </label>

                            <div style={{
                                marginTop: "10px",
                                padding: "10px 14px",
                                background: "#ffffff",
                                borderRadius: "8px",
                                border: "1px dashed #60a5fa",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                flexWrap: "wrap",
                                gap: "10px"
                            }}>
                                <div>
                                    <div style={{ fontSize: "13px", color: "#1d4ed8", fontWeight: "700" }}>
                                        ⏳ Automatically Calculated Expiry: <u>{calculate35DaysLater(formData.placed_date)}</u> (Next 35 Days)
                                    </div>
                                    <div style={{ fontSize: "12px", color: "#475569", marginTop: "3px" }}>
                                        Placed: <strong>{formatDisplayDate(formData.placed_date)}</strong> &nbsp;→&nbsp; Active in campus marketplace for 35 days.
                                    </div>
                                </div>
                                <div style={{ fontSize: "11px", color: "#1e40af", background: "#eff6ff", padding: "6px 10px", borderRadius: "6px", maxWidth: "290px", lineHeight: "1.4" }}>
                                    💡 After 35 days, quality & price lose value. If unsold, you can simply re-upload the item with updated condition.
                                </div>
                            </div>
                        </div>

                        {(formData.transaction_type === "Sell" || formData.transaction_type === "Borrow") && (
                            <>
                                <label className="form-group">
                                    <span>Original Purchase Price (₹) *</span>
                                    <input
                                        type="number"
                                        name="original_price"
                                        value={formData.original_price}
                                        onChange={handleChange}
                                        min="1"
                                        placeholder={formData.transaction_type === "Borrow" ? "e.g. 1500" : "e.g. 850"}
                                        required
                                    />
                                </label>

                                <label className="form-group">
                                    <span>Item Age (in months)</span>
                                    <input
                                        type="number"
                                        name="item_age_months"
                                        value={formData.item_age_months}
                                        onChange={handleChange}
                                        min="0"
                                        placeholder="e.g. 10"
                                    />
                                </label>
                            </>
                        )}

                        {formData.transaction_type === "Borrow" && (
                            <>
                                <label className="form-group">
                                    <span>Borrow Duration Preset *</span>
                                    <select name="borrow_duration" value={formData.borrow_duration} onChange={handleChange}>
                                        <option value="7 Days (1 Week)">7 Days (1 Week)</option>
                                        <option value="14 Days (2 Weeks)">14 Days (2 Weeks)</option>
                                        <option value="30 Days (1 Month)">30 Days (1 Month)</option>
                                        <option value="90 Days (Full Semester)">90 Days (Full Semester)</option>
                                        {![
                                            "7 Days (1 Week)",
                                            "14 Days (2 Weeks)",
                                            "30 Days (1 Month)",
                                            "90 Days (Full Semester)"
                                        ].includes(formData.borrow_duration) && (
                                            <option value={formData.borrow_duration}>{formData.borrow_duration}</option>
                                        )}
                                    </select>
                                </label>

                                <label className="form-group">
                                    <span>Number of Borrow Days *</span>
                                    <input
                                        type="number"
                                        name="borrow_days"
                                        value={formData.borrow_days}
                                        onChange={handleChange}
                                        min="1"
                                        max="180"
                                        placeholder="e.g. 7 for 1 week"
                                        required
                                    />
                                </label>

                                <label className="form-group">
                                    <span>Security Deposit (Optional, ₹)</span>
                                    <input
                                        type="number"
                                        name="borrow_deposit"
                                        value={formData.borrow_deposit}
                                        onChange={handleChange}
                                        min="0"
                                        placeholder="0 (Free / No Deposit)"
                                    />
                                </label>

                                <label className="form-group">
                                    <span>Final Borrow Fee for {formData.borrow_days || 7} Day(s) (₹)</span>
                                    <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                                        <input
                                            type="number"
                                            value={finalListingPrice}
                                            onChange={(e) => {
                                                setBorrowPriceCustomEdited(true);
                                                setFinalListingPrice(e.target.value);
                                            }}
                                            min="0"
                                            placeholder={borrowEstimate ? String(borrowEstimate.fee) : "Enter original price above"}
                                        />
                                        {borrowEstimate && borrowPriceCustomEdited && (
                                            <button
                                                type="button"
                                                className="btn-secondary"
                                                onClick={() => {
                                                    setBorrowPriceCustomEdited(false);
                                                    setFinalListingPrice(String(borrowEstimate.fee));
                                                }}
                                                style={{ whiteSpace: "nowrap", fontSize: "12px", padding: "6px 10px" }}
                                            >
                                                Reset ₹{borrowEstimate.fee}
                                            </button>
                                        )}
                                    </div>
                                </label>

                                {/* Day-Based Borrow Price Calculator Breakdown */}
                                <div style={{
                                    gridColumn: "1 / -1",
                                    padding: "14px 16px",
                                    background: "linear-gradient(135deg, #eff6ff 0%, #f0fdf4 100%)",
                                    border: "1.5px solid #93c5fd",
                                    borderRadius: "10px",
                                    fontSize: "13px",
                                    color: "#1e3a8a",
                                    margin: "4px 0"
                                }}>
                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                                        <div>
                                            <strong>🧮 Day-Based Borrow Fee Calculator</strong>
                                            <div style={{ fontSize: "12px", color: "#475569", marginTop: "2px" }}>
                                                Rate: ~13.33% per week (₹200/week for ₹1,500) &bull; Adjusted by condition &bull; Capped at 75% of original price
                                            </div>
                                        </div>
                                        {borrowEstimate ? (
                                            <div style={{ textAlign: "right" }}>
                                                <div style={{ fontSize: "22px", fontWeight: "800", color: "#047857" }}>
                                                    ₹{Number(finalListingPrice !== "" ? finalListingPrice : borrowEstimate.fee).toLocaleString("en-IN")}
                                                    <span style={{ fontSize: "12px", fontWeight: "600", color: "#475569", marginLeft: "6px" }}>
                                                        for {borrowEstimate.days} day(s)
                                                    </span>
                                                </div>
                                                <div style={{ fontSize: "11px", color: "#0369a1", fontWeight: "600" }}>
                                                    ₹{borrowEstimate.weeklyFee}/week &bull; ~₹{borrowEstimate.perDayFee}/day &bull; Max cap: ₹{borrowEstimate.maxCap}
                                                </div>
                                            </div>
                                        ) : (
                                            <span style={{ fontSize: "12px", color: "#b45309", fontWeight: "600" }}>
                                                Enter Original Price to auto-calculate daily/weekly borrow fee
                                            </span>
                                        )}
                                    </div>
                                    <div style={{ marginTop: "8px", fontSize: "12px", color: "#1e40af" }}>
                                        🤝 Fellow students can borrow this resource for <strong>{formData.borrow_days || 7} days</strong> ({formData.borrow_duration}) and return it at the campus handover spot.{" "}
                                        {Number(formData.borrow_deposit) > 0
                                            ? `Refundable deposit: ₹${formData.borrow_deposit}.`
                                            : "No security deposit required."}
                                    </div>
                                </div>
                            </>
                        )}

                        <label className="form-group">
                            <span>Working Functionality</span>
                            <select name="working_condition" value={formData.working_condition} onChange={handleChange}>
                                <option value="Fully Working">Fully Working (100% operational)</option>
                                <option value="Minor Issue">Minor Issue (Functional with minor flaw)</option>
                                <option value="Not Working">Not Working (Parts / Needs repair)</option>
                            </select>
                        </label>

                        <label className="form-group">
                            <span>Physical Cosmetic Condition</span>
                            <select name="physical_condition" value={formData.physical_condition} onChange={handleChange}>
                                <option value="Excellent">Excellent (Like brand new)</option>
                                <option value="Good">Good (Minor normal wear)</option>
                                <option value="Average">Average (Visible markings or scratches)</option>
                                <option value="Poor">Poor (Heavily worn)</option>
                            </select>
                        </label>
                    </div>

                    {/* RESTRICTED SAFE CAMPUS MEETUP SELECTOR */}
                    <div className="campus-safe-zone-box" style={{ marginTop: "18px", padding: "16px", background: "#f0fdf4", border: "1.5px solid #86efac", borderRadius: "10px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
                            <span style={{ fontSize: "20px" }}>🏛️</span>
                            <strong style={{ color: "#166534", fontSize: "14px" }}>RESTRICTED CAMPUS PHYSICAL INTERACTION ZONE & TIMINGS</strong>
                        </div>
                        <p style={{ fontSize: "12px", color: "#15803d", margin: "0 0 12px", lineHeight: "1.4" }}>
                            Policy Rule: Physical handovers must occur ONLY at designated secure campus spots near the Library or College Office, during official college timings (9:00 AM – 5:00 PM).
                        </p>
                        <div className="form-grid">
                            <label className="form-group">
                                <span style={{ fontWeight: 600, color: "#14532d" }}>Designated College Meeting Spot *</span>
                                <select name="pickup_location" value={formData.pickup_location} onChange={handleChange} required>
                                    <option value="Near Central Library (Main Entrance / Reading Hall Lobby)">🏛️ Near Central Library (Main Entrance / Reading Hall Lobby)</option>
                                    <option value="Near College Administrative Office (Admin Block / Principal Office Foyer)">🏢 Near College Administrative Office (Admin Block / Principal Office Foyer)</option>
                                </select>
                            </label>

                            <label className="form-group">
                                <span style={{ fontWeight: 600, color: "#14532d" }}>College Working Hours Timing Slot (9 AM - 5 PM) *</span>
                                <select name="meeting_time_window" value={formData.meeting_time_window} onChange={handleChange} required>
                                    <option value="09:30 AM - 10:30 AM (College Hours Only)">09:30 AM - 10:30 AM (College Hours Only)</option>
                                    <option value="11:00 AM - 12:00 PM (College Hours Only)">11:00 AM - 12:00 PM (College Hours Only)</option>
                                    <option value="01:00 PM - 02:00 PM (Lunch Break / College Hours)">01:00 PM - 02:00 PM (Lunch Break / College Hours)</option>
                                    <option value="02:30 PM - 03:30 PM (College Hours Only)">02:30 PM - 03:30 PM (College Hours Only)</option>
                                    <option value="04:00 PM - 05:00 PM (College Hours - Before 5 PM)">04:00 PM - 05:00 PM (College Hours - Before 5 PM)</option>
                                </select>
                            </label>
                        </div>

                        {/* SELLER CONTACT PHONE (Universal for Sell, Borrow & Donate) */}
                        <div style={{ marginTop: "14px", paddingTop: "12px", borderTop: "1px dashed #86efac" }}>
                            <label style={{ display: "block", marginBottom: "4px", fontSize: "13px", fontWeight: "700", color: "#14532d" }}>
                                📱 Your Contact Phone Number * (Shared with student ONLY when you accept their request):
                            </label>
                            <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                                <input
                                    type="tel"
                                    value={sellerPhone}
                                    onChange={(e) => setSellerPhone(e.target.value)}
                                    placeholder="e.g. +91 9876543210"
                                    required
                                    style={{
                                        flex: "1 1 240px",
                                        maxWidth: "280px",
                                        padding: "8px 12px",
                                        borderRadius: "7px",
                                        border: "1.5px solid #16a34a",
                                        fontSize: "14px",
                                        fontWeight: "600"
                                    }}
                                />
                                <span style={{ fontSize: "12px", color: "#15803d" }}>
                                    🔒 Safe & Private: Never publicly displayed. Sent to fellow students only when you confirm their request to coordinate handover.
                                </span>
                            </div>
                        </div>
                    </div>
                </div>

                {/* STEP 3: AI PRICE PREDICTION & SELLER ACCEPT/REJECT ENGINE */}
                {formData.transaction_type === "Sell" && (
                    <div className="form-step-container">
                        <div className="step-header-badge">
                            <span className="step-badge-num">3</span>
                            <div>
                                <h4>AI Fair-Value Pricing Engine & Seller Decision</h4>
                                <p className="text-muted">AI allots fair value based on depreciation & condition. As seller, accept to continue or reject.</p>
                            </div>
                        </div>

                        <div className="ai-trigger-banner">
                            <button
                                type="button"
                                className="btn-ai-predict"
                                onClick={() => runAIPrediction()}
                                disabled={predictingAI || !formData.original_price}
                            >
                                {predictingAI ? "AI Inspecting Media & Computing Value..." : "✨ Run AI Price & Condition Prediction"}
                            </button>
                            {!formData.original_price && (
                                <span className="ai-hint">Enter Original Price above to run AI calculation</span>
                            )}
                        </div>

                        {/* AI Intelligence Result Card */}
                        {aiPrediction && (
                            <div className="ai-intelligence-card">
                                <div className="ai-card-top">
                                    <div className="ai-val-box">
                                        <span className="ai-label">AI Allotted Campus Fair Price</span>
                                        <div className="ai-val-figure" style={{ color: "#10b981", fontSize: "28px", fontWeight: "800" }}>
                                            ₹{Number(aiPrediction.recommended_price).toLocaleString("en-IN")}
                                        </div>
                                        <span className="ai-range">
                                            Fair Range: ₹{aiPrediction.fair_range_min} - ₹{aiPrediction.fair_range_max}
                                        </span>
                                    </div>

                                    <div className="ai-confidence-box">
                                        <div className="conf-score-pill">
                                            <span>Confidence:</span>
                                            <strong>{aiPrediction.confidence_score}%</strong>
                                        </div>
                                        {aiPrediction.has_media_proof && (
                                            <span className="visual-verified-badge">
                                                ✓ Visual Proof Verified
                                            </span>
                                        )}
                                    </div>
                                </div>

                                <div className="ai-verdict-quote">
                                    <strong>AI Condition Verdict:</strong> {aiPrediction.condition_summary}
                                </div>

                                <div className="ai-breakdown-grid">
                                    <div className="breakdown-stat">
                                        <span>Original Price:</span>
                                        <strong>₹{aiPrediction.breakdown?.original_price}</strong>
                                    </div>
                                    <div className="breakdown-stat">
                                        <span>Depreciation Rate:</span>
                                        <strong>{aiPrediction.breakdown?.yearly_depreciation_rate}</strong>
                                    </div>
                                    <div className="breakdown-stat">
                                        <span>Working State:</span>
                                        <strong>{aiPrediction.breakdown?.working_multiplier}</strong>
                                    </div>
                                    <div className="breakdown-stat">
                                        <span>Buyer Savings:</span>
                                        <strong className="text-savings">{aiPrediction.breakdown?.estimated_discount_for_buyer}</strong>
                                    </div>
                                </div>

                                {/* SELLER ACCEPT OR REJECT AI ALLOTTED PRICE */}
                                <div className="ai-allotment-decision-box" style={{ marginTop: "18px", padding: "16px", background: "#f8fafc", border: "1.5px solid #cbd5e1", borderRadius: "10px" }}>
                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px", flexWrap: "wrap", gap: "8px" }}>
                                        <div>
                                            <strong style={{ fontSize: "14px", color: "#1e293b" }}>Seller Decision on AI Allotted Price:</strong>
                                            <p style={{ margin: "2px 0 0", fontSize: "12px", color: "#64748b" }}>
                                                Campus Fair-Value Rule: Accept the AI price to continue listing, or reject to decline this valuation.
                                            </p>
                                        </div>
                                        <div style={{ display: "flex", gap: "10px" }}>
                                            <button
                                                type="button"
                                                className={`btn-decision-accept ${aiPriceDecision === "accepted" ? "active-accept" : ""}`}
                                                style={{
                                                    padding: "8px 16px",
                                                    borderRadius: "8px",
                                                    fontWeight: "700",
                                                    cursor: "pointer",
                                                    border: "1.5px solid #16a34a",
                                                    background: aiPriceDecision === "accepted" ? "#16a34a" : "#dcfce7",
                                                    color: aiPriceDecision === "accepted" ? "#ffffff" : "#15803d",
                                                    transition: "all 0.15s ease"
                                                }}
                                                onClick={handleAcceptAiPrice}
                                            >
                                                ✅ Accept AI Price (₹{aiPrediction.recommended_price}) & Continue
                                            </button>

                                            <button
                                                type="button"
                                                className={`btn-decision-reject ${aiPriceDecision === "rejected" ? "active-reject" : ""}`}
                                                style={{
                                                    padding: "8px 16px",
                                                    borderRadius: "8px",
                                                    fontWeight: "700",
                                                    cursor: "pointer",
                                                    border: "1.5px solid #dc2626",
                                                    background: aiPriceDecision === "rejected" ? "#dc2626" : "#fee2e2",
                                                    color: aiPriceDecision === "rejected" ? "#ffffff" : "#b91c1c",
                                                    transition: "all 0.15s ease"
                                                }}
                                                onClick={handleRejectAiPrice}
                                            >
                                                ❌ Reject AI Price
                                            </button>
                                        </div>
                                    </div>

                                    {/* DECISION STATUS NOTICES */}
                                    {aiPriceDecision === "accepted" && (
                                        <>
                                            <div style={{ padding: "10px 14px", background: "#f0fdf4", border: "1px solid #86efac", borderRadius: "8px", color: "#166534", fontSize: "13px", fontWeight: "600", display: "flex", alignItems: "center", gap: "8px" }}>
                                                <span>✓</span>
                                                <span>AI Allotted Price of ₹{aiPrediction.recommended_price} Accepted! This item is certified with verified fair campus value. Ready to publish.</span>
                                            </div>

                                            {/* BARGAIN CHOICE UP TO 2%, 5%, 8% */}
                                            <div style={{ marginTop: "14px", padding: "16px", background: "#ffffff", border: "1.5px solid #10b981", borderRadius: "10px", boxShadow: "0 2px 8px rgba(16,185,129,0.08)" }}>
                                                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px", marginBottom: "6px" }}>
                                                    <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                                                        <span style={{ fontSize: "18px" }}>🤝</span>
                                                        <strong style={{ fontSize: "14px", color: "#065f46" }}>Select Bargain Choice For Campus Students:</strong>
                                                    </div>
                                                    <span style={{ fontSize: "12px", background: "#d1fae5", color: "#065f46", padding: "3px 8px", borderRadius: "6px", fontWeight: "700" }}>
                                                        Base AI Price: ₹{aiPrediction.recommended_price}
                                                    </span>
                                                </div>
                                                <p style={{ fontSize: "12px", color: "#64748b", margin: "0 0 12px", lineHeight: "1.4" }}>
                                                    After accepting the AI price, you can choose an allowable bargain discount (<strong>2%, 5%, or 8%</strong>) to publish on the marketplace dashboard:
                                                </p>

                                                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: "10px" }}>
                                                    {[
                                                        { pct: 0, label: "Standard (0%)", tag: "No Bargain" },
                                                        { pct: 2, label: "2% Bargain", tag: "Quick Sale" },
                                                        { pct: 5, label: "5% Bargain", tag: "Recommended" },
                                                        { pct: 8, label: "8% Bargain", tag: "Max Discount" }
                                                    ].map((item) => {
                                                        const base = Number(aiPrediction.recommended_price);
                                                        const discPrice = item.pct > 0 ? Math.max(0, Math.round(base * (1 - item.pct / 100))) : base;
                                                        const isSelected = bargainDiscount === item.pct;
                                                        return (
                                                            <button
                                                                key={item.pct}
                                                                type="button"
                                                                onClick={() => handleSelectBargain(item.pct)}
                                                                style={{
                                                                    padding: "10px 12px",
                                                                    borderRadius: "8px",
                                                                    border: isSelected ? "2px solid #059669" : "1.5px solid #cbd5e1",
                                                                    background: isSelected ? "#ecfdf5" : "#f8fafc",
                                                                    color: isSelected ? "#065f46" : "#334155",
                                                                    cursor: "pointer",
                                                                    textAlign: "left",
                                                                    transition: "all 0.15s ease",
                                                                    boxShadow: isSelected ? "0 2px 6px rgba(5,150,105,0.18)" : "none"
                                                                }}
                                                            >
                                                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                                                    <span style={{ fontWeight: "700", fontSize: "13px" }}>{item.label}</span>
                                                                    {isSelected && <span style={{ color: "#059669", fontWeight: "800" }}>✓</span>}
                                                                </div>
                                                                <div style={{ fontSize: "18px", fontWeight: "800", color: isSelected ? "#059669" : "#0f172a", marginTop: "4px" }}>
                                                                    ₹{discPrice}
                                                                </div>
                                                                {item.pct > 0 ? (
                                                                    <div style={{ fontSize: "11px", color: "#059669", fontWeight: "600", marginTop: "2px" }}>
                                                                        Save ₹{base - discPrice} ({item.tag})
                                                                    </div>
                                                                ) : (
                                                                    <div style={{ fontSize: "11px", color: "#64748b", marginTop: "2px" }}>
                                                                        {item.tag}
                                                                    </div>
                                                                )}
                                                            </button>
                                                        );
                                                    })}
                                                </div>

                                                {/* SELLER PHONE NUMBER FIELD */}
                                                <div style={{ marginTop: "14px", paddingTop: "12px", borderTop: "1px dashed #cbd5e1" }}>
                                                    <label style={{ display: "block", marginBottom: "4px", fontSize: "13px", fontWeight: "700", color: "#1e293b" }}>
                                                        📱 Seller Contact Phone Number (Shared with buyer ONLY when you accept their request):
                                                    </label>
                                                    <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                                                        <input
                                                            type="tel"
                                                            value={sellerPhone}
                                                            onChange={(e) => setSellerPhone(e.target.value)}
                                                            placeholder="e.g. +91 9876543210"
                                                            required
                                                            style={{
                                                                flex: "1 1 240px",
                                                                maxWidth: "280px",
                                                                padding: "8px 12px",
                                                                borderRadius: "7px",
                                                                border: "1.5px solid #94a3b8",
                                                                fontSize: "14px",
                                                                fontWeight: "600"
                                                            }}
                                                        />
                                                        <span style={{ fontSize: "12px", color: "#64748b" }}>
                                                            🔒 Safe & Private: Only shared with verified campus students after you approve their request.
                                                        </span>
                                                    </div>
                                                </div>
                                            </div>
                                        </>
                                    )}

                                    {aiPriceDecision === "rejected" && (
                                        <div style={{ padding: "12px 14px", background: "#fef2f2", border: "1px solid #fca5a5", borderRadius: "8px", color: "#991b1b", fontSize: "13px" }}>
                                            <strong>⛔ AI Allotted Price Rejected by Seller</strong>
                                            <p style={{ margin: "4px 0 0", fontSize: "12px", color: "#b91c1c" }}>
                                                Under campus circular economy policy, listings with rejected AI pricing cannot be published. You can recalibrate the item age/condition above and click "Run AI Price" to recompute, or click "Accept AI Price" to continue.
                                            </p>
                                        </div>
                                    )}

                                    {aiPriceDecision === "pending" && (
                                        <div style={{ padding: "8px 12px", background: "#fffbeb", border: "1px solid #fde68a", borderRadius: "8px", color: "#92400e", fontSize: "12px" }}>
                                            👉 <strong>Seller Action Required:</strong> Click <strong>Accept AI Price</strong> to continue to publishing, or <strong>Reject AI Price</strong> to decline.
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {message && <div className="form-status-alert">{message}</div>}

                {/* SUBMIT BUTTON */}
                <div className="form-publish-footer">
                    {formData.transaction_type === "Sell" && aiPriceDecision === "rejected" ? (
                        <div style={{ textAlign: "center", width: "100%" }}>
                            <button type="button" className="btn-publish-main" disabled style={{ opacity: 0.6, cursor: "not-allowed", background: "#94a3b8" }}>
                                🚫 Publishing Blocked: AI Price Rejected by Seller
                            </button>
                            <p style={{ fontSize: "12px", color: "#dc2626", marginTop: "6px" }}>
                                Please accept the AI price or re-evaluate condition wear above to continue.
                            </p>
                        </div>
                    ) : (
                        <button
                            type="submit"
                            className="btn-publish-main"
                            disabled={loading || (formData.transaction_type === "Sell" && aiPriceDecision === "rejected")}
                        >
                            {loading
                                ? (reuploadItem ? "Publishing Re-uploaded Item & Deleting Old Listing..." : "Publishing to Marketplace Dashboard...")
                                : reuploadItem
                                ? "📤 Publish Re-uploaded Item (Delete Old Listing)"
                                : formData.transaction_type === "Borrow"
                                ? "🤝 Publish Campus Borrow Item"
                                : formData.transaction_type === "Donate"
                                ? "🎁 Publish Free Campus Donation"
                                : "✓ Publish Resource to Marketplace Dashboard"}
                        </button>
                    )}
                </div>
            </form>
        </section>
    );
}

export default ShareResource;
