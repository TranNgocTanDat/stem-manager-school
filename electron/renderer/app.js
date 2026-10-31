const startButton = document.getElementById('start-button')
const stopButton = document.getElementById('stop-button')
const openWebsiteButton = document.getElementById('open-website-button')
const openLocalButton = document.getElementById('open-local-button')
const statusDot = document.getElementById('status-dot')
const statusTitle = document.getElementById('status-title')
const statusDetail = document.getElementById('status-detail')
const errorMessage = document.getElementById('error-message')
let busy = false

if (/Macintosh|Mac OS X/i.test(navigator.userAgent)) {
  document.querySelector('.brand-caption').textContent = 'Trợ lý báo bài Zalo cho macOS'
  document.querySelector('.steps li').textContent = 'Mở Zalo for Mac và đăng nhập trước.'
  document.querySelector('.notice').textContent = 'macOS cần quyền Trợ năng và Automation để điều khiển Zalo. Tool chỉ dán vào ô soạn tin, không tự gửi và không lưu mật khẩu.'
}

function renderStatus(status) {
  statusDot.classList.toggle('is-running', status.running)
  statusTitle.textContent = status.running ? 'Tool đang chạy' : 'Tool chưa chạy'
  statusDetail.textContent = status.message || ''
  startButton.disabled = busy || status.running
  stopButton.dataset.canStop = status.running && status.owned ? 'true' : 'false'
  stopButton.disabled = busy || stopButton.dataset.canStop !== 'true'
  openLocalButton.disabled = busy || !status.running
}
async function refreshStatus() {
  try {
    const status = await window.zaloDesktop.getStatus()
    renderStatus(status)
    if (status.running) errorMessage.hidden = true
  } catch {
    statusTitle.textContent = 'Không kiểm tra được trạng thái'
    statusDetail.textContent = 'Hãy đóng và mở lại ứng dụng.'
  }
}
async function runAction(button, action) {
  if (busy) return
  busy = true
  startButton.disabled = true
  stopButton.disabled = true
  openWebsiteButton.disabled = true
  openLocalButton.disabled = true
  errorMessage.hidden = true
  button.classList.add('is-loading')
  try {
    const result = await action()
    if (!result.ok) { errorMessage.textContent = result.message || 'Thao tác chưa thành công.'; errorMessage.hidden = false }
    await refreshStatus()
  } catch (error) {
    errorMessage.textContent = error instanceof Error ? error.message : 'Không thực hiện được thao tác.'
    errorMessage.hidden = false
  } finally {
    button.classList.remove('is-loading')
    busy = false
    await refreshStatus()
    openWebsiteButton.disabled = false
  }
}
startButton.addEventListener('click', () => runAction(startButton, () => window.zaloDesktop.startTool()))
stopButton.addEventListener('click', () => runAction(stopButton, () => window.zaloDesktop.stopTool()))
openWebsiteButton.addEventListener('click', async () => {
  try { await window.zaloDesktop.openWebsite() }
  catch (error) { errorMessage.textContent = error instanceof Error ? error.message : 'Không mở được website.'; errorMessage.hidden = false }
})
openLocalButton.addEventListener('click', async () => {
  try {
    const result = await window.zaloDesktop.openLocalTool()
    if (!result.ok) { errorMessage.textContent = result.message; errorMessage.hidden = false }
  } catch (error) { errorMessage.textContent = error instanceof Error ? error.message : 'Không mở được trang ghép nhóm.'; errorMessage.hidden = false }
})
void refreshStatus()
window.setInterval(() => { if (!busy) void refreshStatus() }, 2000)
