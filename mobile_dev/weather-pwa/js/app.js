const form = document.getElementById('weather-form');
const cityInput = document.getElementById('city-input');
const temperatureEl = document.getElementById('temperature');
const cityNameEl = document.getElementById('city-name');
const geoBtn = document.getElementById('geo-btn');

let currentAbortController = null;

const FALLBACK_COORDS_KEY = 'last_known_location';

function showLocationFallback() {
    const saved = localStorage.getItem(FALLBACK_COORDS_KEY);
    if (!saved) return false;

    try {
        const { name, temp } = JSON.parse(saved);
        cityNameEl.textContent = `${name} (из кэша координат)`;
        temperatureEl.textContent = `Температура: ${temp} °C (офлайн-режим)`;
        return true;
    } catch (e) {
        return false;
    }
}

async function loadWeatherByCoords(latitude, longitude, name = 'Моё местоположение') {
    if (currentAbortController) {
        currentAbortController.abort();
    }

    currentAbortController = new AbortController();
    const { signal } = currentAbortController;

    try {
        temperatureEl.textContent = 'Загрузка...';
        cityNameEl.textContent = '';

        const weatherUrl = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${latitude}&lon=${longitude}`;
        const weatherResponse = await fetchWithRetry(weatherUrl, { signal });
        const weatherData = await weatherResponse.json();

        const temp = weatherData.properties.timeseries[0].data.instant.details.air_temperature;

        cityNameEl.textContent = name;
        temperatureEl.textContent = `Температура: ${temp} °C`;

        await saveWeatherToCache(name, { name, temp });

        localStorage.setItem(FALLBACK_COORDS_KEY, JSON.stringify({
            latitude,
            longitude,
            name,
            temp,
            timestamp: Date.now()
        }));

    } catch (error) {
        if (error.name === 'AbortError') {
            console.log('Предыдущий запрос был отменен.');
            return;
        }

        console.error('Ошибка сети, пробуем достать из кэша...');

        const cached = await getWeatherFromCache(name);
        if (cached) {
            const { name: cachedName, temp } = cached.data;
            cityNameEl.textContent = `${cachedName} (из IndexedDB кеша)`;
            temperatureEl.textContent = `Температура: ${temp} °C (офлайн-режим)`;
            return;
        }

        if (showLocationFallback()) {
            return;
        }

        temperatureEl.textContent = 'Ошибка загрузки';
        cityNameEl.textContent = '';
    }
}

async function loadWeather(city) {
    if (currentAbortController) {
        currentAbortController.abort();
    }

    currentAbortController = new AbortController();
    const { signal } = currentAbortController;

    try {
        temperatureEl.textContent = 'Поиск города...';
        cityNameEl.textContent = '';

        const encodedCity = encodeURIComponent(city);
        const geoUrl = `https://nominatim.openstreetmap.org/search?q=${encodedCity}&format=json&limit=1&accept-language=ru`;

        const geoResponse = await fetchWithRetry(geoUrl, { signal });
        const geoData = await geoResponse.json();

        if (!geoData || geoData.length === 0) {
            temperatureEl.textContent = 'Город не найден';
            return;
        }

        const { lat, lon, display_name } = geoData[0];
        const latitude = parseFloat(lat);
        const longitude = parseFloat(lon);
        const name = display_name.split(',')[0];

        await loadWeatherByCoords(latitude, longitude, name);

    } catch (error) {
        if (error.name === 'AbortError') {
            console.log('Предыдущий запрос был отменен.');
            return;
        }

        const cached = await getWeatherFromCache(city);
        if (cached) {
            const { name: cachedName, temp } = cached.data;
            cityNameEl.textContent = `${cachedName} (из IndexedDB кеша)`;
            temperatureEl.textContent = `Температура: ${temp} °C (офлайн-режим)`;
            return;
        }

        temperatureEl.textContent = 'Ошибка поиска города';
        cityNameEl.textContent = '';
    }
}

geoBtn.addEventListener('click', () => {
    if (!navigator.onLine) {
        if (showLocationFallback()) {
            return;
        }
        temperatureEl.textContent = 'Нет сети и сохранённых координат';
        cityNameEl.textContent = '';
        return;
    }

    if (!('geolocation' in navigator)) {
        temperatureEl.textContent = 'Геолокация не поддерживается';
        cityNameEl.textContent = '';
        return;
    }

    temperatureEl.textContent = 'Запрос координат...';
    cityNameEl.textContent = '';

    navigator.geolocation.getCurrentPosition(
        (position) => {
            const { latitude, longitude } = position.coords;
            const displayCoords = `Моё местоположение (${latitude.toFixed(2)}, ${longitude.toFixed(2)})`;
            loadWeatherByCoords(latitude, longitude, displayCoords);
        },
        (error) => {
            if (showLocationFallback()) {
                return;
            }

            cityNameEl.textContent = '';
            switch (error.code) {
                case error.PERMISSION_DENIED:
                    temperatureEl.textContent = 'Доступ к геолокации запрещён';
                    break;
                case error.POSITION_UNAVAILABLE:
                    temperatureEl.textContent = 'Данные о местоположении недоступны';
                    break;
                case error.TIMEOUT:
                    temperatureEl.textContent = 'Истекло время ожидания геопозиции';
                    break;
                default:
                    temperatureEl.textContent = `Ошибка геолокации: ${error.message}`;
                    break;
            }
        },
        {
            enableHighAccuracy: true,
            timeout: 10000,
            maximumAge: 60000
        }
    );
});

form.addEventListener('submit', (e) => {
    e.preventDefault();
    const city = cityInput.value.trim();
    if (city) {
        loadWeather(city);
    }
});

// Камера

const openCameraBtn = document.getElementById('open-camera-btn');
const cameraBox = document.getElementById('camera-box');
const cameraVideo = document.getElementById('camera-video');
const captureBtn = document.getElementById('capture-btn');
const closeCameraBtn = document.getElementById('close-camera-btn');
const photoCanvas = document.getElementById('photo-canvas');
const photoResult = document.getElementById('photo-result');
const capturedPhoto = document.getElementById('captured-photo');
const photoSizeInfo = document.getElementById('photo-size-info');

let mediaStream = null;

function stopCameraStream() {
    if (mediaStream) {
        mediaStream.getTracks().forEach(track => track.stop());
        mediaStream = null;
    }
    cameraVideo.srcObject = null;
    cameraBox.classList.add('hidden');
}

openCameraBtn.addEventListener('click', async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        alert('Ваш браузер не поддерживает работу с камерой');
        return;
    }

    try {
        mediaStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'environment' },
            audio: false
        });

        cameraVideo.srcObject = mediaStream;
        cameraBox.classList.remove('hidden');
        photoResult.classList.add('hidden');
    } catch (err) {
        console.error('Ошибка доступа к камере:', err);
        alert('Не удалось открыть камеру. Проверьте разрешения в браузере.');
    }
});

captureBtn.addEventListener('click', () => {
    if (!mediaStream) return;

    const videoWidth = cameraVideo.videoWidth;
    const videoHeight = cameraVideo.videoHeight;

    const MAX_WIDTH = 800;
    const scale = videoWidth > MAX_WIDTH ? MAX_WIDTH / videoWidth : 1;

    photoCanvas.width = Math.round(videoWidth * scale);
    photoCanvas.height = Math.round(videoHeight * scale);

    const canvas = photoCanvas.getContext('2d');
    canvas.drawImage(cameraVideo, 0, 0, photoCanvas.width, photoCanvas.height);

    const compressedDataUrl = photoCanvas.toDataURL('image/jpeg', 0.7);

    capturedPhoto.src = compressedDataUrl;
    photoResult.classList.remove('hidden');

    const sizeInBytes = Math.round((compressedDataUrl.length * 3) / 4);
    const sizeInKB = (sizeInBytes / 1024).toFixed(1);
    photoSizeInfo.textContent = `JPEG • ${photoCanvas.width}×${photoCanvas.height} • ~${sizeInKB} КБ`;

    stopCameraStream();
});

closeCameraBtn.addEventListener('click', stopCameraStream);

// Датчики движения
const shakeBtn = document.getElementById('shake-btn');
const shakeStatus = document.getElementById('shake-status');
const weatherContainer = document.getElementById('weather-container');

const RANDOM_CITIES = [
    'Токио', 'Лондон', 'Нью-Йорк', 'Париж',
    'Рейкьявик', 'Сидней', 'Алматы', 'Астана',
    'Каир', 'Рио-де-Жанейро', 'Сеул', 'Осло',
    'Стамбул', 'Барселона', 'Дубай', 'Прага'
];

let isShakeGameActive = false;
let lastX = null;
let lastY = null;
let lastZ = null;
let lastShakeTime = 0;

const SHAKE_THRESHOLD = 22;
const SHAKE_COOLDOWN = 1500;

function triggerCityShuffle() {
    if ('vibrate' in navigator) {
        navigator.vibrate([100, 50, 100]);
    }

    weatherContainer.classList.remove('shuffling');
    void weatherContainer.offsetWidth;
    weatherContainer.classList.add('shuffling');

    const currentCity = cityInput.value.trim().toLowerCase();
    const availableCities = RANDOM_CITIES.filter(c => c.toLowerCase() !== currentCity);
    const randomCity = availableCities[Math.floor(Math.random() * availableCities.length)];

    cityInput.value = randomCity;
    loadWeather(randomCity);
}

function handleDeviceMotion(event) {
    const acc = event.accelerationIncludingGravity;
    if (!acc || acc.x === null || acc.y === null || acc.z === null) return;

    if (lastX === null) {
        lastX = acc.x;
        lastY = acc.y;
        lastZ = acc.z;
        return;
    }

    const deltaX = Math.abs(acc.x - lastX);
    const deltaY = Math.abs(acc.y - lastY);
    const deltaZ = Math.abs(acc.z - lastZ);
    const totalDelta = deltaX + deltaY + deltaZ;

    lastX = acc.x;
    lastY = acc.y;
    lastZ = acc.z;

    const now = Date.now();
    if (totalDelta > SHAKE_THRESHOLD && (now - lastShakeTime) > SHAKE_COOLDOWN) {
        lastShakeTime = now;
        triggerCityShuffle();
    }
}

shakeBtn.addEventListener('click', async () => {
    if (isShakeGameActive) {
        window.removeEventListener('devicemotion', handleDeviceMotion);
        isShakeGameActive = false;
        lastX = lastY = lastZ = null;
        shakeBtn.classList.remove('active');
        shakeBtn.textContent = 'Игра Встряхни';
        shakeStatus.classList.add('hidden');
        return;
    }

    if (typeof DeviceMotionEvent === 'undefined') {
        alert('Ваш браузер или устройство не поддерживает датчики движения');
        return;
    }

    if (typeof DeviceMotionEvent.requestPermission === 'function') {
        try {
            const permissionState = await DeviceMotionEvent.requestPermission();
            if (permissionState !== 'granted') {
                alert('Доступ к датчикам движения отклонён');
                return;
            }
        } catch (err) {
            console.error('Ошибка запроса разрешения датчиков:', err);
            alert('Не удалось запросить доступ к датчикам движения');
            return;
        }
    }

    window.addEventListener('devicemotion', handleDeviceMotion);
    isShakeGameActive = true;
    shakeBtn.classList.add('active');
    shakeBtn.textContent = 'Остановить игру перемешивания';
    shakeStatus.classList.remove('hidden');
});
