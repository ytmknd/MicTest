const audioSelect = document.getElementById("audioSource");
const startBtn = document.getElementById("startButton");
const stopBtn = document.getElementById("stopButton");
const meterFill = document.getElementById("vuMeterFill");
const volumeVal = document.getElementById("volumeVal");
const statusMsg = document.getElementById("statusMessage");

let audioCtx;
let analyser;
let micSource;
let dataArray;
let animationFrameId;
let stream;

// 利用可能なマイクを取得してプルダウンに追加
async function getAudioDevices() {
    try {
        // 許可を求める前にデバイスリストを取得しても、ラベルが空の場合があるため
        // 一度 getUserMedia を呼ぶのが確実ですが、ここではまず enumerateDevices を試みます
        await navigator.mediaDevices.getUserMedia({ audio: true }).then(s => {
            s.getTracks().forEach(t => t.stop());
        }).catch(() => {
            statusMsg.textContent = "マイクへのアクセス許可が必要です。";
        });

        const devices = await navigator.mediaDevices.enumerateDevices();
        const audioInputs = devices.filter(device => device.kind === "audioinput");

        audioSelect.innerHTML = "";
        
        if (audioInputs.length === 0) {
           const option = document.createElement("option");
           option.text = "マイクが見つかりません";
           audioSelect.add(option);
           startBtn.disabled = true;
           return;
        }

        audioInputs.forEach(device => {
            const option = document.createElement("option");
            option.value = device.deviceId;
            option.text = device.label || "マイク " + (audioSelect.length + 1);
            audioSelect.appendChild(option);
        });
        
        startBtn.disabled = false;
        statusMsg.textContent = "準備完了: マイクを選択して録音開始を押してください。";

    } catch (err) {
        console.error("デバイスの取得エラー:", err);
        statusMsg.textContent = "デバイスリストの取得に失敗しました。";
    }
}

// デバイス変更時のイベントリスナー
navigator.mediaDevices.ondevicechange = getAudioDevices;

// 初期化
getAudioDevices();

startBtn.addEventListener("click", startRecording);
stopBtn.addEventListener("click", stopRecording);

async function startRecording() {
    await cleanupAudio();

    const deviceId = audioSelect.value;
    const constraints = {
        audio: {
            deviceId: deviceId ? { exact: deviceId } : undefined,
            // エコーキャンセル等を切ると純粋な入力が得られやすいが、
            // 一般的な用途に合わせてデフォルト設定で進めます
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false 
        }
    };

    try {
        stream = await navigator.mediaDevices.getUserMedia(constraints);
        
        // AudioContextの作成
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256; // 解像度
        analyser.smoothingTimeConstant = 0.5; // メーターの動きを少し滑らかに

        micSource = audioCtx.createMediaStreamSource(stream);
        micSource.connect(analyser);

        const bufferLength = analyser.frequencyBinCount;
        dataArray = new Uint8Array(bufferLength);

        startBtn.disabled = true;
        stopBtn.disabled = false;
        audioSelect.disabled = true;
        statusMsg.textContent = "録音中...";
        statusMsg.style.color = "#4CAF50";

        drawMeter();

    } catch (err) {
        console.error("マイクストリームの取得エラー:", err);
        statusMsg.textContent = "マイクの使用を開始できませんでした。";
        statusMsg.style.color = "#f44336";
    }
}

async function stopRecording() {
    await cleanupAudio();

    // リセット
    meterFill.style.width = "0%";
    volumeVal.textContent = "Volume: - dB";
    
    startBtn.disabled = false;
    stopBtn.disabled = true;
    audioSelect.disabled = false;
    statusMsg.textContent = "停止しました。";
    statusMsg.style.color = "#888";
}

async function cleanupAudio() {
    if (animationFrameId) {
        cancelAnimationFrame(animationFrameId);
        animationFrameId = undefined;
    }
    if (stream) {
        stream.getTracks().forEach(track => track.stop());
        stream = undefined;
    }
    if (audioCtx) {
        if (audioCtx.state !== "closed") {
            try {
                await audioCtx.close();
            } catch (err) {
                console.warn("AudioContext close error:", err);
            }
        }
        audioCtx = undefined;
    }
    analyser = undefined;
    micSource = undefined;
    dataArray = undefined;
}

function drawMeter() {
    animationFrameId = requestAnimationFrame(drawMeter);

    analyser.getByteFrequencyData(dataArray);

    // 音量の計算 (RMSやピークなどがあるが、今回は簡易的に平均を使用し、スケーリングする)
    let sum = 0;
    for(let i = 0; i < dataArray.length; i++) {
        sum += dataArray[i];
    }
    const average = sum / dataArray.length;

    // 表示用の補正
    // Web Audio APIの getByteFrequencyData は 0-255 の範囲
    // これをパーセンテージに変換。少し感度を上げるために 1.5倍 程度する
    let percent = (average / 128) * 100;
    
    // 最大値を100に制限
    if (percent > 100) percent = 100;

    // dB表示の近似計算 (20 * log10(amplitude))
    // averageは振幅の目安として使う
    // 完全に正確なdBではないが、相対的な目安として表示
    let db = 20 * Math.log10(average / 255);
    if (!isFinite(db)) db = -100; // 無音時
    
    // スムージングして表示更新
    meterFill.style.width = percent + "%";
    
    // 表示用の数値を更新（少し間引いてもいいが、毎回更新でもOK）
    volumeVal.textContent = "Level: " + Math.floor(db) + " dB";
}
