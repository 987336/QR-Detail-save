const form = document.getElementById('contactForm');
const resultCard = document.getElementById('resultCard');
const qrImg = document.getElementById('qrImg');
const vcfLink = document.getElementById('vcfLink');
const alertPlaceholder = document.getElementById('alertPlaceholder');
const toastContainer = document.getElementById('toastContainer');
const detectLocationBtn = document.getElementById('detectLocation');

function showToast(message, type='success') {
  const id = 't' + Date.now();
  const toast = document.createElement('div');
  toast.className = 'toast align-items-center text-bg-' + (type==='success' ? 'primary' : 'danger') + ' border-0';
  toast.setAttribute('role','alert');
  toast.setAttribute('aria-live','assertive');
  toast.setAttribute('aria-atomic','true');
  toast.innerHTML = `<div class="d-flex"><div class="toast-body text-white">${message}</div><button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="Close"></button></div>`;
  toastContainer.appendChild(toast);
  const bsToast = new bootstrap.Toast(toast, { delay: 4000 });
  bsToast.show();
  toast.addEventListener('hidden.bs.toast', ()=> toast.remove());
}

function showAlert(message, type='success') {
  alertPlaceholder.innerHTML = `<div class="alert alert-${type} alert-dismissible" role="alert">
    ${message}
    <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
  </div>`;
  window.scrollTo({top:0, behavior:'smooth'});
}

detectLocationBtn && detectLocationBtn.addEventListener('click', async () => {
  if (!navigator.geolocation) { showToast('Geolocation not supported', 'danger'); return; }
  detectLocationBtn.disabled = true;
  detectLocationBtn.textContent = 'Detecting...';
  navigator.geolocation.getCurrentPosition(async (pos) => {
    const { latitude, longitude } = pos.coords;
    // fill lat/lng into hidden inputs by creating them temporarily
    let latInput = document.querySelector('input[name="lat"]');
    let lngInput = document.querySelector('input[name="lng"]');
    if (!latInput) {
      latInput = document.createElement('input'); latInput.type='hidden'; latInput.name='lat'; document.getElementById('contactForm').appendChild(latInput);
      lngInput = document.createElement('input'); lngInput.type='hidden'; lngInput.name='lng'; document.getElementById('contactForm').appendChild(lngInput);
    }
    latInput.value = latitude; lngInput.value = longitude;
    showToast('Location captured (lat:' + latitude.toFixed(5) + ')', 'success');
    detectLocationBtn.textContent = 'Location captured';
    detectLocationBtn.disabled = false;
  }, (err) => {
    showToast('Failed to get location: ' + err.message, 'danger');
    detectLocationBtn.textContent = 'Use my current location';
    detectLocationBtn.disabled = false;
  }, { enableHighAccuracy: true, timeout: 10000 });
});

form.addEventListener('submit', async e => {
  e.preventDefault();
  const formData = new FormData(form);
  const payload = {
    name: formData.get('name'),
    phone: formData.get('phone'),
    email: formData.get('email'),
    street: formData.get('street'),
    city: formData.get('city'),
    state: formData.get('state'),
    zip: formData.get('zip'),
    country: formData.get('country'),
    lat: formData.get('lat'),
    lng: formData.get('lng')
  };

  try {
    const res = await fetch('/api/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Server error');

    showAlert('Contact saved successfully!', 'success');
    showToast('Saved: ' + payload.name, 'success');
    qrImg.src = data.qrDataUrl;
    vcfLink && (vcfLink.href = `${window.location.origin}/api/contact/vcf/${data.contactId}`);
    vcfLink && (vcfLink.textContent = 'Download vCard / Open on phone');
    resultCard.style.display = 'block';
    form.reset();
    setTimeout(()=> { window.scrollTo({top: document.body.scrollHeight, behavior:'smooth'}) }, 200);
  } catch (err) {
    showAlert(err.message || 'Error saving contact', 'danger');
    showToast(err.message || 'Error', 'danger');
  }
});
