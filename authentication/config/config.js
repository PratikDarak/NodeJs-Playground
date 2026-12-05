import dotenv from 'dotenv';

dotenv.config();

if (!process.env.MONGO_URL) {
	throw new Error('MONGO_URL is not defined in the environment variables');
}

if (!process.env.JWT_ACCESS_SECRET) {
	throw new Error('JWT_ACCESS_SECRET is not defined in the environment variables');
}

if (!process.env.JWT_REFRESH_SECRET) {
	throw new Error('JWT_REFRESH_SECRET is not defined in the environment variables');
}

if (!process.env.GOOGLE_APP_PASSWORD) {
	throw new Error('GOOGLE_APP_PASSWORD is not defined in the environment variables');
}

const config = {
	PORT: process.env.PORT || 3000,
	JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET,
	JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET,
	MONGO_URL: process.env.MONGO_URL,
	GOOGLE_APP_PASSWORD: process.env.GOOGLE_APP_PASSWORD,
};

export default config;
