# Campus Resource Sharing & Reuse Platform

> A full-stack web application designed for campus communities to buy, sell, borrow, and donate resources (textbooks, lab equipment, components, notes, and calculators) with **live condition proof**, **AI fair-value pricing**, and a **dual-handover confirmation protocol**.

---

## 🌟 Key Platform Features

1. **Marketplace & Discovery**:
   - Live search across resource titles, categories, and descriptions.
   - Transaction type filtering: **Sell**, **Donate** (100% Free), and **Borrow**.
   - Category filtering: **Books**, **Notes**, **Electronics**, **Lab Equipment**, **Components**, and **Other**.
   - Verified condition previews (photos and videos) with condition indicators.

2. **Smart Listing with AI Fair-Value Pricing**:
   - Dynamic depreciation calculation based on category depreciation rate, item age (in months), physical condition (Excellent/Good/Average/Poor), and working condition (Fully Working/Minor Issue/Not Working).
   - Real-time client-side price preview + backend price estimation.
   - Flexibility for the owner to accept or lock a custom final listing price.

3. **Condition Proof & Media Verification**:
   - **Live Webcam Capture**: Take live photos and record proof videos directly in the browser to prevent fraudulent or outdated photos.
   - **Device File Upload**: Fallback option to upload photos and videos from device storage.
   - Cloudinary integration for scalable media hosting, with fallback for offline environments.

4. **Dual-Handover Confirmation Protocol**:
   - Stage 1: Student requests an available item with a custom message.
   - Stage 2: Owner accepts or declines the request.
   - Stage 3: Two-way handover verification:
     - Owner confirms physical item handover.
     - Receiver confirms physical item inspection and receipt.
   - Stage 4: Once both parties confirm, the exchange is marked as **Completed**, item status updates, and both users are prompted to leave a 1-5 star peer rating.

5. **Campus Wanted Board**:
   - Community board for students to post items they are actively searching for.
   - Easily mark requests as fulfilled once another campus peer reaches out.

6. **Peer Reputation & Moderation**:
   - 1-to-5 star rating and review system to build trust on campus.
   - Report listing modal for reporting misleading items, inappropriate content, or overpricing.

7. **Multi-Student Switcher & Notifications**:
   - Instant 1-click active user switcher in the navbar to test peer-to-peer flows (e.g. Student A shares $\rightarrow$ Student B requests $\rightarrow$ Student A accepts $\rightarrow$ both confirm handover $\rightarrow$ Student B rates Student A).
   - In-app notification center with unread count and mark-as-read functionality.

---

## 🏗️ Architecture & Technology Stack

- **Frontend**: React 19, Vite, Modern CSS (Responsive Design System)
- **Backend**: Node.js, Express 5, REST API
- **Database**: MySQL 8.0 with InnoDB (Foreign keys, cascades, indices)
- **Media Storage**: Cloudinary SDK & Multer memory storage
- **Auto-Initialization**: Automatic database table creation and initial seed data upon server startup.

---

## 📁 Project Directory Structure

```text
campu share/
├── package.json                               # Root convenience scripts
├── schema.sql                                 # Complete MySQL database schema & seed data
├── README.md                                  # Platform documentation
├── backend/                                   # Root Express API mirror
└── Campus-resource-sharing-and-reuse-platform/ # Main Application Repository
    ├── backend/                               # Express REST API
    │   ├── config/
    │   │   ├── db.js                          # MySQL connection pool
    │   │   ├── cloudinary.js                  # Cloudinary configuration
    │   │   └── initDb.js                      # Auto table creation & demo data seeder
    │   ├── controllers/                       # REST endpoint controllers
    │   │   ├── userController.js              # Students & profile management
    │   │   ├── resourceController.js          # Listings & AI pricing logic
    │   │   ├── requestController.js           # Item request workflow
    │   │   ├── transactionController.js       # Handover dual-confirmation
    │   │   ├── ratingController.js            # Star ratings & feedback
    │   │   ├── notificationController.js      # Notifications center
    │   │   ├── wantedItemController.js        # Wanted items board
    │   │   ├── reportController.js            # Listing moderation reports
    │   │   └── mediaController.js             # Photo & video uploads
    │   ├── routes/                            # Express route declarations
    │   ├── middleware/uploadMiddleware.js     # Multer file upload filter
    │   ├── .env                               # Environment credentials
    │   └── server.js                          # Main server entrypoint
    └── frontend/                              # Vite + React 19 Frontend
        ├── src/
        │   ├── components/
        │   │   ├── Navbar.jsx                 # Header, notifications & student switcher
        │   │   ├── Marketplace.jsx            # Browse, search, filter & request
        │   │   ├── ShareResource.jsx          # Resource listing form & AI pricing
        │   │   ├── LiveMediaCapture.jsx       # Webcam capture & file upload
        │   │   ├── RequestsAndExchanges.jsx   # Dual-confirmation handover tracker
        │   │   ├── WantedBoard.jsx            # Campus wishlist board
        │   │   ├── RequestModal.jsx           # Request popup modal
        │   │   └── ReportModal.jsx            # Report listing popup modal
        │   ├── App.jsx                        # Main tab navigator
        │   ├── App.css                        # Design system & responsive styles
        │   └── index.css                      # Global theme variables & typography
        ├── vite.config.js                     # Vite build configuration
        └── package.json                       # Frontend dependencies
```

---

## 🚀 Getting Started

### 1. Database Setup (MySQL)
Ensure MySQL is running (e.g. MySQL Server 8.0, XAMPP, or MariaDB).
Credentials configured in `backend/.env`:
```env
PORT=5000
DB_HOST=localhost
DB_USER=root
DB_PASSWORD=Bharathforlearner
DB_NAME=campus_resource_sharing
```
*Note: When the backend server boots, it automatically creates the database and all tables if they do not exist, and seeds initial campus users and sample listings.*

To manually import the schema using MySQL Workbench or CLI:
```bash
mysql -u root -p < schema.sql
```

### 2. Running the Backend Server
```bash
cd "Campus-resource-sharing-and-reuse-platform/backend"
node server.js
```
The API will run at `http://localhost:5000`. You can check health at `http://localhost:5000/api/health`.

### 3. Running the Frontend Application
In a separate terminal:
```bash
cd "Campus-resource-sharing-and-reuse-platform/frontend"
npm.cmd run dev
```
Open your browser at the displayed local URL (typically `http://localhost:5173`).

---

## 🧪 Testing the Dual-Confirmation Peer Flow

You can test the entire student-to-student exchange lifecycle in one browser window:

1. **Student A lists an item**:
   - In the top right switcher, select **Rahul Sharma**.
   - Go to **+ Share Item**, fill in a textbook or calculator, test the AI price estimator, and lock the final price.
2. **Student B requests the item**:
   - Switch active student to **Priya Patel**.
   - Go to **Marketplace**, click **Request Item** on Rahul's item, and write a message.
3. **Student A accepts the request**:
   - Switch back to **Rahul Sharma**.
   - Check the **🔔 Notification bell** (notification will appear).
   - Go to **Exchanges & Requests** $\rightarrow$ **Incoming Requests** and click **✓ Accept Request**.
4. **Physical Handover & Dual Confirmation**:
   - Click **Go to Handover Tracker**.
   - Rahul clicks **"I Have Handed Over This Item"**.
   - Switch active student to **Priya Patel**.
   - Priya clicks **"I Have Inspected & Received This Item"**.
   - The exchange status automatically advances to **Completed**!
5. **Rate Experience**:
   - Priya or Rahul clicks **"Rate Experience"** and submits 5 stars + feedback.
