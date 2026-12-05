import express from "express";

const app = express();
const PORT = 3000;

app.use(express.json());

let notes = [];

app.get("/notes", (req, res) => {
	res.json({
		success: true,
		data: notes,
	});
});

app.post("/notes", (req, res) => {
	const { title, content } = req.body;
	const newNote = { id: notes.length + 1, title, content };
	notes.push(newNote);
	res.status(201).json({
		success: true,
		message: "Note added successfully",
		data: newNote,
	});
});

app.get("/notes/:id", (req, res) => {
	const noteId = parseInt(req.params.id);
	const note = notes.find((n) => n.id === noteId);

	if (!note) {
		return res.status(404).json({
			success: false,
			message: "Note not found",
		});
	}

	res.json({
		success: true,
		message: "Note retrieved successfully",
		data: note,
	});
});

app.put("/notes/:id", (req, res) => {
	const noteId = parseInt(req.params.id);
	const { title, content } = req.body;
	const note = notes.find((n) => n.id === noteId);

	if (!note) {
		return res.status(404).json({
			success: false,
			message: "Note not found",
		});
	}

	note.title = title || note.title;
	note.content = content || note.content;
	res.json({
		success: true,
		message: "Note updated successfully",
		data: note,
	});
});

app.delete("/notes/:id", (req, res) => {
	const noteId = parseInt(req.params.id);
	const noteIndex = notes.findIndex((n) => n.id === noteId);

	if (noteIndex === -1) {
		return res.status(404).json({
			success: false,
			message: "Note not found",
		});
	}

	const deletedNote = notes.splice(noteIndex, 1);
	res.json({
		success: true,
		message: "Note deleted successfully",
		data: deletedNote,
	});
});

app.listen(PORT, () => {
	console.log(`Server is running on http://localhost:${PORT}`);
});
