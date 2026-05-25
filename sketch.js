/**
 * 台北市即時雨量顯示系統
 * 採用 p5.js 撰寫
 */

let rainData = null;
// 原始 API 網址
let targetUrl = 'https://wic.gov.taipei/OpenData/API/Rain/Get?stationNo=&loginId=open_rain&dataKey=85452C1D';
// 改用 corsproxy.io 作為代理伺服器，解決原本 AllOrigins 頻繁出現的 408 逾時問題
let apiUrl = 'https://corsproxy.io/?' + encodeURIComponent(targetUrl);
let padding = 30;
let refreshBtn; // 儲存按鈕物件
let lastUpdatedTime = ""; // 紀錄最後抓取資料的時間

// Mappa 變數
let myMap;
let canvas;
const mappa = new Mappa('Leaflet');

// 地圖設定
const options = {
  lat: 25.0478,
  lng: 121.5319,
  zoom: 12,
  style: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
};

function setup() {
  // 建立全螢幕畫布
  canvas = createCanvas(windowWidth, windowHeight);
  
  // 初始化地圖並將畫布疊加在其上
  myMap = mappa.tileMap(options);
  myMap.overlay(canvas);
  
  // 建立重新整理按鈕
  refreshBtn = createButton('手動更新資料');
  updateButtonPosition();
  refreshBtn.mousePressed(refreshData);
  // 設定按鈕樣式 (選用)
  refreshBtn.style('padding', '8px 16px');
  refreshBtn.style('cursor', 'pointer');
  refreshBtn.style('background-color', '#007bff');
  refreshBtn.style('color', 'white');
  refreshBtn.style('border', 'none');
  refreshBtn.style('border-radius', '4px');

  // 抓取 JSON 資料
  refreshData(true); 

  // 設定自動更新：每 10 分鐘執行一次 (10 分鐘 * 60 秒 * 1000 毫秒)
  setInterval(() => refreshData(false), 10 * 60 * 1000); 
  
  textFont('sans-serif');
}

function draw() {
  // 清除背景，讓地圖磁磚（Tiles）顯示出來
  clear(); 
  
  if (rainData) {
    drawMarkers();
    if (hoveredStation) drawTooltip(hoveredStation);
  }

  if (!rainData) {
    // 尚未取得資料時顯示讀取中
    fill(100);
    textSize(18);
    textStyle(NORMAL);
    text("正在從台北市政府 API 獲取即時資料中 (透過代理伺服器)...", padding, 100);
  }

  drawUIOverlay();
}

// 觸發 API 更新
function refreshData(showLoading = true) {
  if (showLoading) rainData = null; 
  loadJSON(apiUrl, gotData, handleError);
}

// 繪製固定的標題與表頭區域，確保在最上層
function drawUIOverlay() {
  noStroke();
  // 標題背景塊
  fill(255, 255, 255, 200);
  rect(padding - 10, 20, 480, 80, 10); 

  fill(33, 37, 41);
  textSize(24);
  textStyle(BOLD);
  text("台北市即時雨量監測 (Real-time Rainfall)", padding, 50);
  
  noStroke();
  if (lastUpdatedTime) {
    textSize(12);
    fill(120);
    text("資料獲取時間: " + lastUpdatedTime + " (每 10 分鐘自動更新)", padding, 85);
  }

  // --- 左下角顏色圖例 ---
  const legendX = padding;
  const legendY = height - padding - 100;
  
  fill(255, 255, 255, 200);
  rect(legendX - 10, legendY - 10, 220, 110, 10);

  textSize(14);
  textStyle(BOLD);
  fill(33);
  text("雨量等級圖例 (1h)", legendX, legendY + 10);

  textStyle(NORMAL);
  textSize(12);
  
  // 大雨
  fill(255, 0, 0, 220);
  ellipse(legendX + 5, legendY + 35, 20, 14);
  fill(50);
  text("> 40 mm (大雨警示)", legendX + 25, legendY + 39);

  // 有雨
  fill(0, 102, 204, 220);
  ellipse(legendX + 5, legendY + 60, 20, 14);
  fill(50);
  text("> 0 mm (目前有雨)", legendX + 25, legendY + 64);

  // 無雨
  fill(150, 150, 150, 200);
  ellipse(legendX + 5, legendY + 85, 20, 14);
  fill(50);
  text("0 mm (目前無雨)", legendX + 25, legendY + 89);
}

// 成功取得資料後的處理
function gotData(data) {
  console.log("API Response:", data); 
  // 檢查資料格式，有些 API 會封裝在 Data 屬性中
  if (Array.isArray(data)) {
    rainData = data;
  } else if (data && data.Data && Array.isArray(data.Data)) {
    rainData = data.Data;
  } else if (data && typeof data === 'object') {
    // 嘗試尋找物件中任何是陣列的屬性
    for (let key in data) {
      if (Array.isArray(data[key])) {
        rainData = data[key];
        break;
      }
    }
  }

  // 根據 1 小時雨量進行降冪排序，讓雨量最大的站在最上面
  if (rainData) {
    rainData.sort((a, b) => {
      let valA = parseFloat(a.Rain1hr) || 0;
      let valB = parseFloat(b.Rain1hr) || 0;
      return valB - valA;
    });
  }

  // 紀錄資料抓取成功的時間
  let now = new Date();
  lastUpdatedTime = now.toLocaleString();
}

// 錯誤處理
function handleError(err) {
  console.error("API 讀取失敗: ", err);
}

// 在地圖上繪製標記
function drawMarkers() {
  let currentHover = null; 
  
  for (let i = 0; i < rainData.length; i++) {
    let item = rainData[i];
    
    // 確保有經緯度資料才繪製
    if (item.Lat && item.Lon) {
      // 將經緯度轉換為畫布像素座標
      let pos = myMap.latLngToPixel(item.Lat, item.Lon);
      
      // 只繪製在畫面內的點
      if (pos.x < 0 || pos.x > width || pos.y < 0 || pos.y > height) continue;

      let rain1h = parseFloat(item.Rain1hr) || 0;

      // 繪製標記點
      let baseH = map(rain1h, 0, 100, 15, 60, true);
      let ellW = baseH * 1.5; // 寬度為高度的 1.5 倍
      let ellH = baseH;

      if (rain1h > 40) {
        fill(255, 0, 0, 220); // 大雨警示紅色
      } else if (rain1h > 0) {
        fill(0, 102, 204, 220); // 有雨藍色
      } else {
        fill(150, 150, 150, 180); // 無雨灰色
      }
      
      // 橢圓碰撞偵測邏輯 (x^2/a^2 + y^2/b^2 <= 1)
      let dx = mouseX - pos.x;
      let dy = mouseY - pos.y;
      let rx = ellW / 2 + 2;
      let ry = ellH / 2 + 2;
      if ((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1) {
        currentHover = item;
        stroke(255, 255, 0); 
        strokeWeight(4);
      } else {
        stroke(255); 
        strokeWeight(1.5);
      }
      
      ellipse(pos.x, pos.y, ellW, ellH);
    }
  }
  // 更新全域的懸停狀態，確保 Tooltip 拿到正確資料
  hoveredStation = currentHover;
}

// 繪製滑鼠懸停時的詳細資訊資訊框
function drawTooltip(item) {
  let pos = myMap.latLngToPixel(item.Lat, item.Lon);
  let info = [
    `測站: ${item.StationName}`,
    `行政區: ${item.CityName || '未知'}`,
    `1時雨量: ${parseFloat(item.Rain1hr).toFixed(1)} mm`,
    `24時雨量: ${parseFloat(item.Rain24hr).toFixed(1)} mm`,
    `時間: ${item.Time || item.PublishTime}`
  ];
  
  push();
  let boxW = 200;
  let boxH = info.length * 20 + 10;
  // 確保彈窗不會超出右側螢幕
  let tx = pos.x + 15 + boxW > width ? pos.x - boxW - 15 : pos.x + 15;
  let ty = pos.y - boxH / 2;

  fill(255, 255, 255, 230);
  stroke(100);
  strokeWeight(1);
  rect(tx, ty, boxW, boxH, 5);
  
  noStroke();
  fill(0);
  textSize(13);
  textAlign(LEFT, TOP);
  for(let i=0; i<info.length; i++) {
    text(info[i], tx + 10, ty + 8 + i * 20);
  }
  pop();
}

// 更新按鈕位置
function updateButtonPosition() {
  if (refreshBtn) {
    refreshBtn.position(width - 150, 35);
  }
}

// 當視窗縮放時自動調整畫布大小
function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  updateButtonPosition();
}
