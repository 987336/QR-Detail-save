require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const mongoose = require('mongoose');
const QRCode = require('qrcode');
const fs = require('fs');
const path = require('path');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(bodyParser.urlencoded({ extended: false }));
app.use(bodyParser.json());
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
app.use(express.static(path.join(__dirname, 'public')));

const PORT = process.env.PORT || 3000;
const MONGODB_URI = process.env.MONGODB_URI;
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;
const DB_NAME = process.env.DB_NAME || 'QR_DATA';

if (!MONGODB_URI) {
  console.error('Please set MONGODB_URI in .env');
  process.exit(1);
}

mongoose.connect(MONGODB_URI, { dbName: DB_NAME, useNewUrlParser: true, useUnifiedTopology: true })
  .then(() => console.log('MongoDB connected to DB:', DB_NAME))
  .catch(err => { console.error(err); process.exit(1); });

const contactSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  phone: { type: String, required: true, unique: true, trim: true },
  email: { type: String, unique: true, sparse: true, trim: true },
  address: {
    street: String,
    city: String,
    state: String,
    zip: String,
    country: String
  },
  location: { // optional geolocation
    lat: Number,
    lng: Number
  },
  qrPath: String,
  createdAt: { type: Date, default: Date.now }
});

contactSchema.index({ phone: 1 }, { unique: true });
contactSchema.index({ email: 1 }, { unique: true, sparse: true });

const Contact = mongoose.model('Contact', contactSchema);

app.post('/api/create', async (req, res) => {
  try {
    const { name, phone, email, street, city, state, zip, country, lat, lng } = req.body;
    if (!name || !phone) return res.status(400).json({ error: 'Name and phone are required.' });

    const contact = new Contact({
      name,
      phone,
      email,
      address: { street, city, state, zip, country },
      location: lat && lng ? { lat: parseFloat(lat), lng: parseFloat(lng) } : undefined
    });

    await contact.save();

    const vcardUrl = `${BASE_URL}/api/contact/vcf/${contact._id}`;
    const dataUrl = await QRCode.toDataURL(vcardUrl);

    const base64Data = dataUrl.replace(/^data:image\/png;base64,/, '');
    const uploadsDir = path.join(__dirname, 'uploads');
    if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir);
    const filePath = path.join(uploadsDir, `${contact._id}.png`);
    fs.writeFileSync(filePath, base64Data, 'base64');

    contact.qrPath = `/uploads/${contact._id}.png`;
    await contact.save();

    res.json({ success: true, contactId: contact._id, qrDataUrl: dataUrl, qrPath: contact.qrPath });
  } catch (err) {
    console.error(err);
    if (err.code === 11000) {
      const dupField = Object.keys(err.keyValue || {}).join(', ');
      return res.status(400).json({ error: `Duplicate value for field(s): ${dupField}` });
    }
    res.status(500).json({ error: 'Server error' });
  }
});

app.get('/api/contact/vcf/:id', async (req, res) => {
  try {
    const contact = await Contact.findById(req.params.id);
    if (!contact) return res.status(404).send('Contact not found');

    const vcard = [];
    vcard.push('BEGIN:VCARD');
    vcard.push('VERSION:3.0');
    const [firstName, ...rest] = (contact.name || '').split(' ');
    const lastName = rest.join(' ');
    vcard.push(`N:${lastName};${firstName};;;`);
    vcard.push(`FN:${contact.name}`);
    if (contact.phone) vcard.push(`TEL;TYPE=CELL:${contact.phone}`);
    if (contact.email) vcard.push(`EMAIL;TYPE=INTERNET:${contact.email}`);
    const addr = contact.address || {};
    if (addr.street || addr.city || addr.state || addr.zip || addr.country) {
      vcard.push(`ADR;TYPE=HOME:;;${addr.street || ''};${addr.city || ''};${addr.state || ''};${addr.zip || ''};${addr.country || ''}`);
    }
    vcard.push('END:VCARD');

    const vcardStr = vcard.join('\r\n');

    res.setHeader('Content-Type', 'text/vcard; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${(contact.name||'contact').replace(/\s+/g,'_')}.vcf"`);
    res.send(vcardStr);
  } catch (err) {
    console.error(err);
    res.status(500).send('Server error');
  }
});

app.get('/api/contacts', async (req, res) => {
  try {
    const contacts = await Contact.find().sort({ createdAt: -1 }).lean();
    res.json(contacts);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

app.get('/api/contact/:id', async (req, res) => {
  try {
    const contact = await Contact.findById(req.params.id).lean();
    if (!contact) return res.status(404).json({ error: 'Not found' });
    res.json(contact);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/data', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'data.html'));
});

app.get('/data/view/:id', async (req, res) => {
  try {
    const contact = await Contact.findById(req.params.id).lean();
    if (!contact) return res.status(404).send('Not found');
    const addr = contact.address || {};
    const html = `
      <!doctype html>
      <html>
      <head>
        <meta charset="utf-8"/>
        <meta name="viewport" content="width=device-width,initial-scale=1"/>
        <title>View Contact - ${contact.name}</title>
        <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.2/dist/css/bootstrap.min.css" rel="stylesheet">
        <style>body{padding:20px;background:#f6f8fb;font-family:Inter, system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial}</style>
      </head>
      <body>
        <div class="container">
          <a href="/data" class="btn btn-sm btn-secondary mb-3">← Back</a>
          <div class="row g-3">
            <div class="col-lg-6">
              <div class="card shadow-sm">
                <div class="card-body">
                  <h3 class="mb-1">${contact.name}</h3>
                  <p class="text-muted mb-2">${contact.email || ''}</p>
                  <p><strong>Phone:</strong> ${contact.phone}</p>
                  <p><strong>Address:</strong><br/>
                    ${addr.street ? addr.street + '<br/>' : ''}
                    ${addr.city? addr.city + ', ' : ''}${addr.state? addr.state + ' ' : ''}${addr.zip? '-' + addr.zip : ''}<br/>
                    ${addr.country? addr.country : ''}
                  </p>
                  ${contact.location ? `<p><strong>Location:</strong> ${contact.location.lat.toFixed(5)}, ${contact.location.lng.toFixed(5)}</p>` : ''}
                  <p class="text-muted"><small>Created: ${new Date(contact.createdAt).toLocaleString()}</small></p>
                </div>
              </div>
            </div>
            <div class="col-lg-6">
              <div class="card shadow-sm text-center p-4">
                <h5>QR Code</h5>
                ${contact.qrPath ? `<img src="${contact.qrPath}" alt="QR" style="max-width:320px;border-radius:12px;box-shadow:0 6px 18px rgba(0,0,0,0.08)"/>` : 'No QR available'}
                <div class="mt-3"><a class="btn btn-primary" href="${BASE_URL}/api/contact/vcf/${contact._id}">Download vCard</a></div>
              </div>
            </div>
          </div>
        </div>
      </body>
      </html>
    `;
    res.send(html);
  } catch (err) {
    console.error(err);
    res.status(500).send('Server error');
  }
});

app.listen(PORT, () => {
  console.log(`Server running on ${BASE_URL}`);
});
