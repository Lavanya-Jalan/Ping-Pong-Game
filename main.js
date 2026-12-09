
const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");
const video = document.getElementById("camera");

const cameraButton = document.getElementById("cameraButton");
const startButton = document.getElementById("startButton");
const restartButton = document.getElementById("restartButton");
const overlayStart = document.getElementById("overlayStart");

const modelStatus = document.getElementById("modelStatus");
const cameraStatus = document.getElementById("cameraStatus");
const gameStatus = document.getElementById("gameStatus");
const statusDot = document.getElementById("statusDot");

const playerScoreDisplay = document.getElementById("playerScore");
const computerScoreDisplay = document.getElementById("computerScore");

const overlay = document.getElementById("gameOverlay");
const overlayTitle = document.getElementById("overlayTitle");
const overlayText = document.getElementById("overlayText");

const WIDTH = canvas.width;
const HEIGHT = canvas.height;

const PADDLE_WIDTH = 13;
const PADDLE_HEIGHT = 105;
const BALL_RADIUS = 10;
const WINNING_SCORE = 5;

let stream = null;
let detector = null;
let modelReady = false;
let cameraReady = false;
let gameRunning = false;
let poseLoopActive = false;

let wristY = HEIGHT / 2;
let wristDetected = false;

let playerScore = 0;
let computerScore = 0;

let previousTime = 0;

const player = {
    x: 35,
    y: HEIGHT / 2 - PADDLE_HEIGHT / 2
};

const computer = {
    x: WIDTH - 48,
    y: HEIGHT / 2 - PADDLE_HEIGHT / 2
};

const ball = {
    x: WIDTH / 2,
    y: HEIGHT / 2,
    vx: 5,
    vy: 3
};

function updateStatus(message, state) {
    modelStatus.textContent = message;

    statusDot.className = state || "";
}

async function loadDetector() {
    if (detector) return;

    updateStatus("Loading MoveNet...", "");

    try {
        await tf.setBackend("webgl");
        await tf.ready();

        detector = await poseDetection.createDetector(
            poseDetection.SupportedModels.MoveNet,
            {
                modelType: poseDetection.movenet.modelType.SINGLEPOSE_LIGHTNING,
                enableSmoothing: true
            }
        );

        modelReady = true;

        updateStatus("MoveNet ready", "ready");

    } catch (error) {
        console.error(error);

        updateStatus("Model loading failed", "error");

        throw error;
    }
}

async function startCamera() {
    try {
        cameraButton.disabled = true;

        gameStatus.textContent = "Requesting camera access...";

        stream = await navigator.mediaDevices.getUserMedia({
            video: {
                width: 640,
                height: 480,
                facingMode: "user"
            },
            audio: false
        });

        video.srcObject = stream;

        await video.play();

        cameraReady = true;

        cameraStatus.textContent = "ON";

        await loadDetector();

        startButton.disabled = false;

        gameStatus.textContent =
            "Camera and body tracking are ready.";

        cameraButton.textContent = "Camera Enabled";

        if (!poseLoopActive) {
            poseLoopActive = true;
            detectPose();
        }

    } catch (error) {
        console.error(error);

        cameraButton.disabled = false;

        gameStatus.textContent =
            "Unable to start camera or load model. Check your connection and permissions.";

        cameraStatus.textContent = "OFF";
    }
}

async function detectPose() {
    while (poseLoopActive && cameraReady && detector) {
        try {
            const poses = await detector.estimatePoses(video);

            if (poses.length > 0) {
                const rightWrist = poses[0].keypoints.find(
                    point => point.name === "right_wrist"
                );

                if (rightWrist && rightWrist.score > 0.25) {
                    wristY =
                        rightWrist.y * HEIGHT / video.videoHeight;

                    wristDetected = true;
                } else {
                    wristDetected = false;
                }

            } else {
                wristDetected = false;
            }

        } catch (error) {
            console.error("Pose detection error:", error);
            wristDetected = false;
        }

        await new Promise(resolve => setTimeout(resolve, 80));
    }
}

function resetBall(direction) {
    ball.x = WIDTH / 2;
    ball.y = HEIGHT / 2;

    ball.vx = 5 * direction;
    ball.vy = (Math.random() * 4) - 2;

    if (Math.abs(ball.vy) < 1.2) {
        ball.vy = 1.5;
    }

    player.y = HEIGHT / 2 - PADDLE_HEIGHT / 2;
    computer.y = HEIGHT / 2 - PADDLE_HEIGHT / 2;
}

function updateScore() {
    playerScoreDisplay.textContent = playerScore;
    computerScoreDisplay.textContent = computerScore;
}

function finishGame(winner) {
    gameRunning = false;

    overlay.classList.remove("hidden");

    overlayTitle.textContent =
        winner === "player" ? "You win!" : "Computer wins";

    overlayText.textContent =
        `${playerScore} - ${computerScore}`;

    overlayStart.textContent = "Play Again";

    gameStatus.textContent =
        winner === "player" ? "Congratulations!" : "Match finished.";
}

function startGame() {
    if (!cameraReady || !modelReady) {
        gameStatus.textContent =
            "Enable the camera and wait for the model to load.";

        return;
    }

    playerScore = 0;
    computerScore = 0;

    updateScore();

    resetBall(Math.random() > 0.5 ? 1 : -1);

    gameRunning = true;

    overlay.classList.add("hidden");

    gameStatus.textContent =
        "Game in progress. Move your right wrist to control the paddle.";

    previousTime = performance.now();
}

function restartGame() {
    playerScore = 0;
    computerScore = 0;

    updateScore();

    resetBall(Math.random() > 0.5 ? 1 : -1);

    gameRunning = false;

    overlay.classList.remove("hidden");

    overlayTitle.textContent = "Ready for another match?";

    overlayText.textContent =
        "Move your right wrist to control your paddle.";

    overlayStart.textContent = "Start Game";

    gameStatus.textContent = "Match reset.";
}

function movePaddles(delta) {
    if (wristDetected) {
        const targetY = wristY - PADDLE_HEIGHT / 2;

        player.y += (targetY - player.y) * 0.22 * delta;
    }

    player.y = Math.max(
        0,
        Math.min(HEIGHT - PADDLE_HEIGHT, player.y)
    );

    const targetComputerY =
        ball.vx > 0
            ? ball.y - PADDLE_HEIGHT / 2
            : HEIGHT / 2 - PADDLE_HEIGHT / 2;

    const difference = targetComputerY - computer.y;

    const computerSpeed = 4.2 * delta;

    computer.y += Math.max(
        -computerSpeed,
        Math.min(computerSpeed, difference)
    );

    computer.y = Math.max(
        0,
        Math.min(HEIGHT - PADDLE_HEIGHT, computer.y)
    );
}

function checkPaddleCollision() {
    if (
        ball.vx < 0 &&
        ball.x - BALL_RADIUS <= player.x + PADDLE_WIDTH &&
        ball.x + BALL_RADIUS >= player.x &&
        ball.y >= player.y &&
        ball.y <= player.y + PADDLE_HEIGHT
    ) {
        ball.x = player.x + PADDLE_WIDTH + BALL_RADIUS;

        ball.vx = Math.abs(ball.vx) * 1.04;

        const hitPosition =
            (ball.y - (player.y + PADDLE_HEIGHT / 2)) /
            (PADDLE_HEIGHT / 2);

        ball.vy = hitPosition * 5;
    }

    if (
        ball.vx > 0 &&
        ball.x + BALL_RADIUS >= computer.x &&
        ball.x - BALL_RADIUS <= computer.x + PADDLE_WIDTH &&
        ball.y >= computer.y &&
        ball.y <= computer.y + PADDLE_HEIGHT
    ) {
        ball.x = computer.x - BALL_RADIUS;

        ball.vx = -Math.abs(ball.vx) * 1.04;

        const hitPosition =
            (ball.y - (computer.y + PADDLE_HEIGHT / 2)) /
            (PADDLE_HEIGHT / 2);

        ball.vy = hitPosition * 5;
    }

    const maxSpeed = 10;

    ball.vx = Math.max(
        -maxSpeed,
        Math.min(maxSpeed, ball.vx)
    );

    ball.vy = Math.max(
        -maxSpeed,
        Math.min(maxSpeed, ball.vy)
    );
}

function updateBall(delta) {
    ball.x += ball.vx * delta;
    ball.y += ball.vy * delta;

    if (ball.y - BALL_RADIUS <= 0) {
        ball.y = BALL_RADIUS;
        ball.vy = Math.abs(ball.vy);
    }

    if (ball.y + BALL_RADIUS >= HEIGHT) {
        ball.y = HEIGHT - BALL_RADIUS;
        ball.vy = -Math.abs(ball.vy);
    }

    checkPaddleCollision();

    if (ball.x + BALL_RADIUS < 0) {
        computerScore++;
        updateScore();

        if (computerScore >= WINNING_SCORE) {
            finishGame("computer");
        } else {
            resetBall(1);
        }
    }

    if (ball.x - BALL_RADIUS > WIDTH) {
        playerScore++;
        updateScore();

        if (playerScore >= WINNING_SCORE) {
            finishGame("player");
        } else {
            resetBall(-1);
        }
    }
}

function drawBackground() {
    ctx.fillStyle = "#173b31";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    if (cameraReady && video.readyState >= 2) {
        ctx.save();

        ctx.translate(WIDTH, 0);
        ctx.scale(-1, 1);

        ctx.globalAlpha = 0.16;

        ctx.drawImage(video, 0, 0, WIDTH, HEIGHT);

        ctx.restore();

        ctx.globalAlpha = 1;
    }

    ctx.fillStyle = "rgba(12, 36, 29, 0.66)";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
}

function drawCourt() {
    ctx.strokeStyle = "rgba(255,255,255,0.4)";
    ctx.lineWidth = 2;

    ctx.strokeRect(15, 15, WIDTH - 30, HEIGHT - 30);

    ctx.setLineDash([9, 10]);

    ctx.beginPath();
    ctx.moveTo(WIDTH / 2, 15);
    ctx.lineTo(WIDTH / 2, HEIGHT - 15);
    ctx.stroke();

    ctx.setLineDash([]);
}

function drawPaddles() {
    ctx.fillStyle = "#e35d52";

    ctx.fillRect(
        player.x,
        player.y,
        PADDLE_WIDTH,
        PADDLE_HEIGHT
    );

    ctx.fillStyle = "#f1eee2";

    ctx.fillRect(
        computer.x,
        computer.y,
        PADDLE_WIDTH,
        PADDLE_HEIGHT
    );
}

function drawBall() {
    ctx.beginPath();

    ctx.arc(
        ball.x,
        ball.y,
        BALL_RADIUS,
        0,
        Math.PI * 2
    );

    ctx.fillStyle = "#ffffff";

    ctx.fill();
}

function drawTrackingStatus() {
    ctx.font = "13px Arial";

    ctx.fillStyle = "#ffffff";

    ctx.fillText(
        wristDetected ? "WRIST TRACKING ACTIVE" : "LOOKING FOR WRIST...",
        28,
        HEIGHT - 27
    );
}

function draw() {
    drawBackground();
    drawCourt();
    drawPaddles();
    drawBall();

    if (cameraReady) {
        drawTrackingStatus();
    }
}

function gameLoop(time) {
    const delta = previousTime
        ? Math.min((time - previousTime) / 16.67, 2)
        : 1;

    previousTime = time;

    if (gameRunning) {
        movePaddles(delta);
        updateBall(delta);
    }

    draw();

    requestAnimationFrame(gameLoop);
}

cameraButton.addEventListener("click", startCamera);

startButton.addEventListener("click", startGame);

overlayStart.addEventListener("click", startGame);

restartButton.addEventListener("click", restartGame);

window.addEventListener("beforeunload", function () {
    poseLoopActive = false;

    if (stream) {
        stream.getTracks().forEach(track => track.stop());
    }

    if (detector) {
        detector.dispose();
    }
});

requestAnimationFrame(gameLoop);
