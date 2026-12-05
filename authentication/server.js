import app from './src/app.js';
import config from './config/config.js';
import connectDb from './config/database.js';

connectDb()
	.then(() => {
		app.listen(config.PORT, () => {
			console.log(`Server is running on http://localhost:${config.PORT}`);
		});
	})
	.catch((error) => {
		console.error('Error connecting to database:', error);
	});
