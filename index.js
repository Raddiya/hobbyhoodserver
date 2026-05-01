require("dotenv").config();
const express = require("express");
const admin = require("firebase-admin");
const cors = require("cors");

const app = express();
const port = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());

// Firebase Admin Setup
// Firebase Admin Setup
let serviceAccount;
try {
  if (process.env.FIREBASE_SERVICE_ACCOUNT) {
    serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
  } else {
    serviceAccount = require("./serviceAccountKey.json");
  }
} catch (error) {
  console.error("Firebase Service Account Key not found or invalid. Please add serviceAccountKey.json to the root or set FIREBASE_SERVICE_ACCOUNT env var.");
}

if (serviceAccount) {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
  });
}

// Only access Firestore if Firebase was successfully initialized
let db, hobbyCollection, myGroupCollection;
if (admin.apps.length > 0) {
  db = admin.firestore();
  hobbyCollection = db.collection("hobbies");
  myGroupCollection = db.collection("myGroups");
}

const dbCheck = (req, res, next) => {
  if (!db) {
    return res.status(503).send({ message: "Database not initialized. Please check server logs." });
  }
  next();
};

// GET: All hobbies
app.get("/hobbies", dbCheck, async (req, res) => {
  try {
    const userEmail = req.query.userEmail;
    let query = hobbyCollection;

    if (userEmail) {
      query = query.where("userEmail", "==", userEmail);
    }

    const snapshot = await query.get();
    const result = snapshot.docs.map(doc => ({ _id: doc.id, ...doc.data() }));
    res.send(result);
  } catch (error) {
    console.error("Failed to get hobbies:", error);
    res.status(500).send({ message: "Internal server error" });
  }
});

// POST: Add a new hobby
app.post("/hobbies", dbCheck, async (req, res) => {
  try {
    const result = await hobbyCollection.add(req.body);
    res.send({ insertedId: result.id });
  } catch (error) {
    console.error("Failed to add hobby:", error);
    res.status(500).send({ message: "Internal server error" });
  }
});

// POST: Add to My Groups if not already added by the same user
app.post("/my-groups", dbCheck, async (req, res) => {
  try {
    const { _id: hobbyId, userEmail, ...rest } = req.body;

    if (!hobbyId || !userEmail) {
      return res.status(400).send({ message: "Group must have hobbyId (_id) and userEmail" });
    }

    // Check if user already added this hobby
    const existing = await myGroupCollection
      .where("hobbyId", "==", hobbyId)
      .where("userEmail", "==", userEmail)
      .get();

    if (!existing.empty) {
      return res.status(400).send({ message: "Already added to My Groups" });
    }

    const groupDoc = {
      hobbyId,
      userEmail,
      ...rest,
    };

    const result = await myGroupCollection.add(groupDoc);
    res.send({ insertedId: result.id });
  } catch (error) {
    console.error("Failed to add to groups:", error);
    res.status(500).send({ message: "Internal server error" });
  }
});

// GET: All My Groups by userEmail
app.get("/my-groups", dbCheck, async (req, res) => {
  try {
    const userEmail = req.query.userEmail;
    if (!userEmail) {
      return res.status(400).send({ message: "User email required" });
    }
    const snapshot = await myGroupCollection.where("userEmail", "==", userEmail).get();
    const result = snapshot.docs.map(doc => ({ _id: doc.id, ...doc.data() }));
    res.send(result);
  } catch (error) {
    console.error("Failed to get user groups:", error);
    res.status(500).send({ message: "Internal server error" });
  }
});

// DELETE: Remove a group by its unique _id and userEmail
app.delete("/my-groups/:id", dbCheck, async (req, res) => {
  try {
    const id = req.params.id;
    const userEmail = req.query.userEmail;

    if (!userEmail) {
      return res.status(400).send({ success: false, message: "User email required" });
    }

    const docRef = myGroupCollection.doc(id);
    const doc = await docRef.get();

    if (!doc.exists || doc.data().userEmail !== userEmail) {
      return res.status(404).send({ success: false, message: "Group not found or not authorized" });
    }

    await docRef.delete();
    res.send({ success: true, message: "Group removed" });
  } catch (error) {
    console.error("Delete failed:", error);
    return res.status(400).send({ success: false, message: "Invalid group ID" });
  }
});

// PUT: Update a group by its unique _id and userEmail
app.put("/my-groups/:id", dbCheck, async (req, res) => {
  try {
    const id = req.params.id;
    const userEmail = req.query.userEmail;
    const updateData = req.body;

    if (!userEmail) {
      return res.status(400).send({ success: false, message: "User email required" });
    }

    if (!updateData || Object.keys(updateData).length === 0) {
      return res.status(400).send({ success: false, message: "Update data required" });
    }

    const docRef = myGroupCollection.doc(id);
    const doc = await docRef.get();

    if (!doc.exists || doc.data().userEmail !== userEmail) {
      return res.status(404).send({ success: false, message: "Group not found or not authorized" });
    }

    await docRef.update(updateData);
    res.send({ success: true, message: "Group updated successfully" });
  } catch (error) {
    console.error("Update failed:", error);
    res.status(400).send({ success: false, message: "Invalid group ID" });
  }
});

// GET: All groups (all documents in myGroups collection)
app.get("/all-groups", dbCheck, async (req, res) => {
  try {
    const snapshot = await myGroupCollection.get();
    const result = snapshot.docs.map(doc => ({ _id: doc.id, ...doc.data() }));
    res.send(result);
  } catch (error) {
    console.error("Failed to get all groups:", error);
    res.status(500).send({ message: "Internal server error" });
  }
});

app.get("/", (req, res) => {
  res.send("🎉 Hobby Group Server is Running!");
});

app.listen(port, () => {
  console.log(`🚀 Server listening at http://localhost:${port}`);
});
