import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import User from '../models/user.model.js';
import Session from '../models/session.model.js';
import Otp from '../models/otp.model.js';
import config from '../config/config.js';
import { sendEmail } from '../services/email.service.js';
import { generateOtp, getOtpHTML } from '../utils/utils.js';

export const register = async (req, res) => {
	const { username, email, password } = req.body;

	const isAlreadyRegistered = await User.findOne({
		$or: [{ username }, { email }],
	});

	if (isAlreadyRegistered) {
		return res.status(409).json({ message: 'Username or email already exists.' });
	}

	const hashedPassword = await bcrypt.hash(password, 12);
	const user = await User.create({ username, email, password: hashedPassword });

	const otp = generateOtp();
	const html = getOtpHTML(otp);

	const otpHash = crypto.createHash('sha256').update(otp).digest('hex');
	await Otp.create({
		email: email,
		userId: user._id,
		otpHash,
	});

	await sendEmail(email, 'OTP Verification', `Your OTP code is ${otp}`, html);

	res.status(201).json({
		message: 'User registered successfully.',
		user: {
			username: user.username,
			email: user.email,
			verified: user.verified,
		},
	});
};

export const login = async (req, res) => {
	const { username, password } = req.body;
	if (!username || !password) {
		return res.status(400).json({ message: 'Username and password are required.' });
	}

	const user = await User.findOne({ username });
	if (!user) {
		return res.status(401).json({ message: 'Invalid username or password.' });
	}

	if (!user.verified) {
		return res.status(401).json({ message: 'Email not verified. Please verify your email before logging in.' });
	}

	const isPasswordValid = await bcrypt.compare(password, user.password);
	if (!isPasswordValid) {
		return res.status(401).json({ message: 'Invalid username or password.' });
	}

	const refreshToken = jwt.sign({ id: user._id }, config.JWT_REFRESH_SECRET, { expiresIn: '7d' });

	const refreshTokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
	const session = await Session.create({
		userId: user._id,
		refreshTokenHash,
		ipAddress: req.ip,
		userAgent: req.get('User-Agent'),
	});
	await session.save();

	const accessToken = jwt.sign(
		{
			id: user._id,
			sessionId: session._id,
		},
		config.JWT_ACCESS_SECRET,
		{ expiresIn: '15m' },
	);

	res.cookie('refreshToken', refreshToken, {
		httpOnly: true,
		secure: true,
		sameSite: 'strict',
		maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
	});

	res.status(200).json({
		message: 'User logged in successfully.',
		user: {
			username: user.username,
			email: user.email,
		},
		token: accessToken,
	});
};

export const getMe = async (req, res) => {
	const token = req.headers.authorization?.split(' ')[1];
	if (!token) {
		return res.status(401).json({ message: 'No token provided.' });
	}

	const decoded = jwt.verify(token, config.JWT_ACCESS_SECRET);
	const user = await User.findById(decoded.id);

	res.status(200).json({
		message: 'User data retrieved successfully.',
		user: {
			username: user.username,
			email: user.email,
		},
	});
};

export const refreshToken = async (req, res) => {
	const refreshToken = req.cookies.refreshToken;

	if (!refreshToken) {
		return res.status(401).json({ message: 'No refresh token provided.' });
	}

	const decoded = jwt.verify(refreshToken, config.JWT_REFRESH_SECRET);

	const refreshTokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
	const session = await Session.findOne({ refreshTokenHash, revoked: false });
	if (!session) {
		return res.status(401).json({ message: 'Invalid refresh token.' });
	}

	const newAccessToken = jwt.sign({ id: decoded.id }, config.JWT_ACCESS_SECRET, { expiresIn: '15m' });

	const newRefreshToken = jwt.sign({ id: decoded.id }, config.JWT_REFRESH_SECRET, { expiresIn: '7d' });

	const newRefreshTokenHash = crypto.createHash('sha256').update(newRefreshToken).digest('hex');
	session.refreshTokenHash = newRefreshTokenHash;
	await session.save();

	res.cookie('refreshToken', newRefreshToken, {
		httpOnly: true,
		secure: true,
		sameSite: 'strict',
		maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
	});

	res.status(200).json({
		message: 'Access token refreshed successfully.',
		token: newAccessToken,
	});
};

export const logout = async (req, res) => {
	const refreshToken = req.cookies.refreshToken;
	if (!refreshToken) {
		return res.status(401).json({ message: 'No refresh token provided.' });
	}

	const refreshTokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
	const session = await Session.findOne({ refreshTokenHash, revoked: false });
	if (!session) {
		return res.status(401).json({ message: 'Invalid refresh token.' });
	}

	session.revoked = true;
	await session.save();

	res.clearCookie('refreshToken');
	res.status(200).json({ message: 'Logged out successfully.' });
};

export const logoutAll = async (req, res) => {
	const refreshToken = req.cookies.refreshToken;
	if (!refreshToken) {
		return res.status(401).json({ message: 'No refresh token provided.' });
	}

	const decoded = jwt.verify(refreshToken, config.JWT_REFRESH_SECRET);

	await Session.updateMany({ userId: decoded.id, revoked: false }, { revoked: true });

	res.clearCookie('refreshToken');
	res.status(200).json({ message: 'Logged out of all devices successfully.' });
};

export const verifyEmail = async (req, res) => {
	const { email, otp } = req.body;

	const otpHash = crypto.createHash('sha256').update(otp).digest('hex');
	const otpRecord = await Otp.findOne({ email, otpHash });
	if (!otpRecord) {
		return res.status(400).json({ message: 'Invalid OTP or email.' });
	}

	const user = await User.findByIdAndUpdate(otpRecord.userId, { verified: true }, { returnDocument: 'after' });

	await Otp.deleteMany({ userId: otpRecord.userId });
	res.status(200).json({
		message: 'Email verified successfully.',
		user: {
			username: user.username,
			email: user.email,
			verified: user.verified,
		},
	});
};
