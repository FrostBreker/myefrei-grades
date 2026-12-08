import {MongoClient, MongoClientOptions} from "mongodb";
import {ensureMongoIndexes} from "@lib/db/ensureIndexes";

const options: MongoClientOptions = {
    maxPoolSize: 20,
    minPoolSize: 2,
    maxIdleTimeMS: 60_000,
    serverSelectionTimeoutMS: 5_000,
};

// Declare the global type for TypeScript
declare global {
    var _mongoClientPromise: Promise<MongoClient> | undefined;
}

let clientPromise: Promise<MongoClient>;

// Only initialize MongoDB connection at runtime, not during build
let uri = process.env.MONGODB_URI;

// Clean up URI - remove quotes, BOM, and trim whitespace
if (uri) {
    // Remove BOM if present
    if (uri.charCodeAt(0) === 0xFEFF) {
        uri = uri.slice(1);
    }
    // Remove quotes and trim
    uri = uri.replace(/^["']|["']$/g, '').trim();
}

// Validate URI format
if (uri && !uri.startsWith('mongodb://') && !uri.startsWith('mongodb+srv://')) {
    console.error('❌ Invalid MONGODB_URI format. Expected to start with "mongodb://" or "mongodb+srv://"');
    console.error('   Current value starts with:', JSON.stringify(uri.substring(0, 30)));
    uri = undefined;
}

// Ensure a default database name (myEfreiGrades) is present in the URI path so client.db() never falls back to "test"
if (uri) {
    const defaultDbName = process.env.MONGODB_DB || "myEfreiGrades";
    const uriMatch = uri.match(/^(mongodb(?:\+srv)?:\/\/(?:[^@]+@)?[^/?]+)(\/[^?]*)?(\?.*)?$/);
    if (uriMatch) {
        const [, base, pathPart, queryPart = ""] = uriMatch;
        if (!pathPart || pathPart === "/") {
            uri = `${base}/${defaultDbName}${queryPart}`;
        }
    }
}

if (uri) {
    // Reuse the MongoClient promise across module reloads and serverless invocations
    if (!global._mongoClientPromise) {
        const client = new MongoClient(uri, options);
        global._mongoClientPromise = client.connect().then((connectedClient) => {
            // Fire-and-forget index creation once per process
            void ensureMongoIndexes(connectedClient.db());
            return connectedClient;
        });
    }
    clientPromise = global._mongoClientPromise;
} else {
    // During build or if URI is invalid - create a promise that throws when used
    clientPromise = Promise.reject(
        new Error('MONGODB_URI is not configured. Please check your environment variables.')
    );
    // Prevent unhandled rejection during module load
    clientPromise.catch(() => {});
}

export default clientPromise;