import express from 'express';
import {
	register,
	login,
	getMe,
	refreshToken,
	logout,
	logoutAll,
	verifyEmail,
} from '../controllers/auth.controller.js';

const authRouter = express.Router();

authRouter.post('/register', register);
authRouter.post('/login', login);
authRouter.get('/get-me', getMe);
authRouter.get('/refresh-token', refreshToken);
authRouter.get('/logout', logout);
authRouter.get('/logout-all', logoutAll);
authRouter.post('/verify-email', verifyEmail);

export default authRouter;
