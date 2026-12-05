export function generateOtp() {
	return Math.floor(100000 + Math.random() * 900000).toString();
}

export function getOtpHTML(otp) {
	return `
        <p>Your OTP code is <strong>${otp}</strong>.</p>
    `;
}
