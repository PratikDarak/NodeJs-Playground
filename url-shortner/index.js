import fs from 'fs';
import http from 'http';
import { v4 as uuidv4 } from 'uuid';

const PORT = 3000;

const server = http.createServer((req, res) => {
    if(req.method === "POST" && req.url === "/shorten") {
        let body = '';
        req.on('data', chunk => body += chunk.toString());
        req.on('end', () => {
            const url = new URLSearchParams(body).get('url');
            const shortId = uuidv4().slice(0, 6);
            const data = fs.readFileSync('shortened_urls.json', 'utf-8');
            const shortenedUrls = JSON.parse(data);
            shortenedUrls[shortId] = url;
            fs.writeFileSync('shortened_urls.json', JSON.stringify(shortenedUrls, null, 2));
            res.writeHead(200, { 'Content-Type': 'text/html' });
            res.write(`<p>URL ${url} shortened to <a href="http://localhost:${PORT}/${shortId}">http://localhost:${PORT}/${shortId}</a>!</p>`);
            return res.end();
        });
    } else if(req.method === "GET" && req.url.startsWith("/")) {
        const shortId = req.url.slice(1);
        const data = fs.readFileSync('shortened_urls.json', 'utf-8');
        const shortenedUrls = JSON.parse(data);
        const originalUrl = shortenedUrls[shortId];
        if(originalUrl) {
            res.writeHead(302, { 'Location': originalUrl });
            return res.end();
        } else {
            res.writeHead(404, { 'Content-Type': 'text/html' });
            res.write(`<p>Shortened URL not found!</p>`);
            return res.end();
        }
    } else if(req.method === "GET" && req.url === "/") {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.write(`
            <form method="POST" action="/shorten">
                <input type="text" name="url" placeholder="Enter URL to shorten" required>
                <button type="submit">Shorten</button>
            </form>    
        `);
        return res.end();
    }
});

server.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
});