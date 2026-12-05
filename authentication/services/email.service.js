import nodemailer from 'nodemailer';
import config from '../config/config.js';

const transporter = nodemailer.createTransport({
	service: 'gmail',
	auth: {
		user: 'gamingoutofbox@gmail.com',
		pass: config.GOOGLE_APP_PASSWORD, // The 16-character App Password
	},
});

transporter.verify((error, success) => {
	if (error) {
		console.error('Error connecting to email server:', error);
	} else {
		console.log('Email server is ready to take our messages');
	}
});

export const sendEmail = async (to, subject, text, html) => {
	try {
		await transporter.sendMail({
			from: 'gamingoutofbox@gmail.com',
			to,
			subject,
			text,
			html,
		});
		console.log('Email sent successfully');
	} catch (error) {
		console.error('Error sending email:', error);
	}
};
