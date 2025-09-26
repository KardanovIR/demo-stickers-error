import 'dotenv/config'
import {Telegraf} from 'telegraf'
import axios from 'axios'
import FormData from 'form-data'
import sharp from 'sharp'
import slugify from 'slugify'
import {readFile} from 'fs/promises'


const BOT_TOKEN = process.env.BOT_TOKEN
if (!BOT_TOKEN) {
	console.error('Missing BOT_TOKEN in .env')
	process.exit(1)
}

const bot = new Telegraf(BOT_TOKEN)
let botUsername = ''

// Simple in-memory session (per user)
const sessions = new Map()

function getSession(userId) {
	if (!sessions.has(userId)) sessions.set(userId, {currentSet: null, queued: []})
	return sessions.get(userId)
}

// Helpers
const tgApi = (method) => `https://api.telegram.org/bot${BOT_TOKEN}/${method}`
const tgFile = (filePath) => `https://api.telegram.org/file/bot${BOT_TOKEN}/${filePath}`

async function getFileUrl(fileId) {
	const {data} = await axios.get(tgApi('getFile'), {params: {file_id: fileId}})
	if (!data.ok) throw new Error('getFile failed')
	return tgFile(data.result.file_path)
}

function normalizeShortName(name) {
	return slugify(name, {lower: true, strict: true})
}

function buildSetName(short, username) {
	// Sticker set name must end with _by_<botusername>
	return `${normalizeShortName(short)}_by_${username}`
}

async function fetchBuffer(url) {
	const {data} = await axios.get(url, {responseType: 'arraybuffer'})
	return Buffer.from(data)
}

async function toPng512(buffer) {
	// Telegram accepts PNG (and WEBP). We standardize static images to 512x512 PNG.
	return sharp(buffer).resize(512, 512, {fit: 'contain', background: {r: 0, g: 0, b: 0, alpha: 0}}).png().toBuffer()
}

async function createNewStickerSet({userId, name, title, emojis, stickerBuffer, stickerType}) {
	const form = new FormData()
	form.append('user_id', String(userId))
	form.append('name', name)
	form.append('title', title)
	if (stickerType === 'static') {
		form.append('png_sticker', stickerBuffer, {filename: 'sticker.png', contentType: 'image/png'})
	} else if (stickerType === 'animated') {
		form.append('tgs_sticker', stickerBuffer, {filename: 'sticker.tgs', contentType: 'application/json'})
	} else if (stickerType === 'video') {
		form.append('webm_sticker', stickerBuffer, {filename: 'sticker.webm', contentType: 'video/webm'})
	}
	form.append('emojis', emojis || '🙂')

	const {data} = await axios.post(tgApi('createNewStickerSet'), form, {headers: form.getHeaders()})
	if (!data.ok) throw new Error(JSON.stringify(data))
	return true
}

async function addStickerToSet({userId, name, emojis, stickerBuffer, stickerType}) {
	const form = new FormData()
	form.append('user_id', String(userId))
	form.append('name', name)
	if (stickerType === 'static') {
		form.append('png_sticker', stickerBuffer, {filename: 'sticker.png', contentType: 'image/png'})
	} else if (stickerType === 'animated') {
		form.append('tgs_sticker', stickerBuffer, {filename: 'sticker.tgs', contentType: 'application/json'})
	} else if (stickerType === 'video') {
		form.append('webm_sticker', stickerBuffer, {filename: 'sticker.webm', contentType: 'video/webm'})
	}
	form.append('emojis', emojis || '🙂')

	const {data} = await axios.post(tgApi('addStickerToSet'), form, {headers: form.getHeaders()})
	if (!data.ok) throw new Error(JSON.stringify(data))
	return true
}

bot.start(async (ctx) => {
	const me = await ctx.telegram.getMe()
	botUsername = me.username
	await ctx.reply(
		`Hi! I can create a sticker set for you.\n\n` +
		`Send: /newpack <short_name>;<Title>;<emojis>\n` +
		`Example: /newpack coolcats;Cool Cats 😺;😺😸\nThen send an image/WEBP/.tgs/.webm. First file creates the set, next ones will be added.`
	)
})

bot.command('testfail', async (ctx) => {
	const userId = ctx.from.id
	const session = getSession(userId)

	if (!session.currentSet || !session.currentSet.name) {
		return ctx.reply('First create a set with /newpack before adding the test-lottie sticker.')
	}

	try {
		// Load the local TGS file
		const tgsBuffer = await readFile('./lottie-blinged-out.tgs')

		if (!session.created) {
			await createNewStickerSet({
				userId,
				name: session.currentSet.name,
				title: session.currentSet.title,
				emojis: session.currentSet.emojis, stickerBuffer: tgsBuffer, stickerType: 'animated'
			});
			session.created = true
			await ctx.reply(`✅ Sticker set created! Open: https://t.me/addstickers/${session.currentSet.name}`)
		} else {
			await addStickerToSet({
				userId, name: session.currentSet.name,
				emojis: session.currentSet.emojis,
				stickerBuffer: tgsBuffer,
				stickerType: 'animated'
			})
			await ctx.reply('➕ Added sticker to your set!')
		}

		await ctx.reply('✅ Added test-lottie.tgs to your current sticker set!')
	} catch (err) {
		console.error('Failed to add test-lottie:', err)
		console.error(session);
		await ctx.reply('❌ Could not add the test-lottie sticker.')
	}
})


bot.command('testsuccess', async (ctx) => {
	const userId = ctx.from.id
	const session = getSession(userId)

	if (!session.currentSet || !session.currentSet.name) {
		return ctx.reply('First create a set with /newpack before adding the test-lottie sticker.')
	}

	try {
		// Load the local TGS file
		const tgsBuffer = await readFile('./test-lottie-2.tgs')

		if (!session.created) {
			await createNewStickerSet({
				userId,
				name: session.currentSet.name,
				title: session.currentSet.title,
				emojis: session.currentSet.emojis, stickerBuffer: tgsBuffer, stickerType: 'animated'
			});
			session.created = true
			await ctx.reply(`✅ Sticker set created! Open: https://t.me/addstickers/${session.currentSet.name}`)
		} else {
			await addStickerToSet({
				userId, name: session.currentSet.name,
				emojis: session.currentSet.emojis,
				stickerBuffer: tgsBuffer,
				stickerType: 'animated'
			})
			await ctx.reply('➕ Added sticker to your set!')
		}

		await ctx.reply('✅ Added test-lottie.tgs to your current sticker set!')
	} catch (err) {
		console.error('Failed to add test-lottie:', err)
		console.error(session);
		await ctx.reply('❌ Could not add the test-lottie sticker.')
	}
})


bot.command('newpack', async (ctx) => {
	const userId = ctx.from.id
	const session = getSession(userId)
	const text = ctx.message.text
	const parts = text.replace(/^\/newpack\s*/, '').split(';')
	if (parts.length < 2) {
		return ctx.reply('Format: /newpack <short_name>;<Title>;<emojis (optional)>')
	}
	const shortName = parts[0].trim()
	const title = parts[1].trim()
	const emojis = (parts[2] || '🙂').trim()

	if (!botUsername) {
		const me = await ctx.telegram.getMe()
		botUsername = me.username
	}

	const setName = buildSetName(shortName, botUsername)
	session.currentSet = {name: setName, title, emojis}
	await ctx.reply(
		`Great! Your set will be named: \n${setName}\nTitle: ${title}\nEmojis: ${emojis}\n\nNow send your first sticker file (PNG/JPG/WEBP or .tgs/.webm).`
	)
})

async function handleMedia(ctx, fileId, mime, isPhoto = false) {
	const userId = ctx.from.id
	const session = getSession(userId)
	if (!session.currentSet) {
		return ctx.reply('First run /newpack <short_name>;<Title>;<emojis>')
	}
	const {name, title, emojis} = session.currentSet

	const url = await getFileUrl(fileId)
	let buffer = await fetchBuffer(url)

	let stickerType = 'static'
	if (mime === 'application/x-tgsticker' || (ctx.message?.document?.file_name || '').endsWith('.tgs')) {
		stickerType = 'animated'
	} else if (mime === 'video/webm' || (ctx.message?.document?.file_name || '').endsWith('.webm')) {
		stickerType = 'video'
	} else {
		// static image (photo/png/jpg/webp) -> convert to 512x512 PNG
		buffer = await toPng512(buffer)
	}

	try {
		if (!session.created) {
			await createNewStickerSet({userId, name, title, emojis, stickerBuffer: buffer, stickerType})
			session.created = true
			await ctx.reply(`✅ Sticker set created! Open: https://t.me/addstickers/${name}`)
		} else {
			await addStickerToSet({userId, name, emojis, stickerBuffer: buffer, stickerType})
			await ctx.reply('➕ Added sticker to your set!')
		}
	} catch (e) {
		console.error(e)
		await ctx.reply('❌ Failed: ' + (e?.message || 'unknown error'))
	}
}

bot.on('photo', async (ctx) => {
	const photos = ctx.message.photo
	const largest = photos[photos.length - 1]
	await handleMedia(ctx, largest.file_id, 'image/jpeg', true)
})

bot.on('document', async (ctx) => {
	const doc = ctx.message.document;
	await handleMedia(ctx, doc.file_id, doc.mime_type || 'application/octet-stream')
})

bot.on('sticker', async (ctx) => {
	// If user forwards an existing sticker, we can try to grab its file and reuse it
	const st = ctx.message.sticker
	if (!st) return
	const fileId = st.file_id
	// Telegram delivers stickers as WEBP/WEBM/TGS internally; just pass through
	const url = await getFileUrl(fileId)
	const buffer = await fetchBuffer(url)
	const userId = ctx.from.id
	const session = getSession(userId)
	if (!session.currentSet) return ctx.reply('First run /newpack <short_name>;<Title>;<emojis>')
	const {name, title, emojis} = session.currentSet
	const stickerType = st.is_animated ? 'animated' : st.is_video ? 'video' : 'static'
	try {
		if (!session.created) {
			await createNewStickerSet({userId, name, title, emojis, stickerBuffer: buffer, stickerType})
			session.created = true
			await ctx.reply(`✅ Sticker set created! Open: https://t.me/addstickers/${name}`)
		} else {
			await addStickerToSet({userId, name, emojis, stickerBuffer: buffer, stickerType})
			await ctx.reply('➕ Added sticker to your set!')
		}
	} catch (e) {
		console.error(e)
		await ctx.reply('❌ Failed: ' + (e?.message || 'unknown error'))
	}
})

bot.launch().then(() => console.log('Bot is running'))

process.once('SIGINT', () => bot.stop('SIGINT'))
process.once('SIGTERM', () => bot.stop('SIGTERM'))
