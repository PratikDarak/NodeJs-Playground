import config from '../config/config.js';
import mongoose from 'mongoose';

async function connectDb() {
	await mongoose.connect(config.MONGO_URL);
	console.log('Connected to MongoDB');
}

export default connectDb;
