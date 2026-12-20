# Windows PowerShell 5.1. No key is accepted as a command-line argument.
param([switch]$CameraCheck)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[Windows.Forms.Application]::EnableVisualStyles()
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$store = Join-Path $root '.presage.local'
Set-Location -LiteralPath $root
if (!$CameraCheck -and (!(Test-Path -LiteralPath 'dist/index.html') -or !(Test-Path -LiteralPath 'tools/presage/node_modules/@smartspectra/node-sdk'))) {
    Write-Warning 'Follow docs/PULSE.md to build Mirage and install the local SDK first.'
    exit 1
}
$form = New-Object Windows.Forms.Form
$form.Text = 'Mirage Pulse   |   Local setup'
$form.ClientSize = New-Object Drawing.Size(515, 442)
$form.Font = New-Object Drawing.Font('Segoe UI', 10)
$form.StartPosition = 'CenterScreen'
$form.FormBorderStyle = 'FixedDialog'
$form.MaximizeBox = $false
$form.AutoScaleMode = 'Dpi'
$form.BackColor = [Drawing.Color]::FromArgb(32, 31, 35)
$form.ForeColor = [Drawing.Color]::WhiteSmoke
function Add-PulseControl($kind, $caption, $x, $y, $width, $height) {
    $c = New-Object ("Windows.Forms." + $kind)
    $c.Text = $caption
    $c.SetBounds($x, $y, $width, $height)
    $form.Controls.Add($c)
    return $c
}
$title = Add-PulseControl Label 'Connect SmartSpectra' 24 18 298 38
$title.Font = New-Object Drawing.Font('Segoe UI', 17)
$preview = Add-PulseControl Button 'Check camera...' 328 18 161 36
$preview.FlatStyle = 'Flat'
$preview.ForeColor = [Drawing.Color]::LightBlue
$register = Add-PulseControl LinkLabel 'Get a free key' 25 66 150 26
$portal = Add-PulseControl LinkLabel 'Sign in and check credits' 195 66 290 26
foreach ($link in $register, $portal) {
    $link.LinkColor = $link.VisitedLinkColor = [Drawing.Color]::LightBlue
}
$register.Add_LinkClicked({ Start-Process 'https://physiology.presagetech.com/auth/register' })
$portal.Add_LinkClicked({ Start-Process 'https://physiology.presagetech.com/auth/login' })
$hint = Add-PulseControl Label 'Paste the API key from your developer portal' 25 105 460 28
$box = Add-PulseControl TextBox '' 25 137 464 32
$box.UseSystemPasswordChar = $true
$box.AccessibleName = 'SmartSpectra API key'
$box.ShortcutsEnabled = $true
$remember = Add-PulseControl CheckBox 'Remember this key encrypted for my Windows account' 25 177 465 30
$credits = Add-PulseControl CheckBox 'I checked my account and have enough free credits' 25 210 465 30
$note = Add-PulseControl Label 'Check camera shows framing and FPS locally without credits. Live pulse needs separate consent. Presage shares measurements with Anthropic. Check credits before each use.' 25 252 460 70
$note.ForeColor = [Drawing.Color]::LightGray
$status = Add-PulseControl Label '' 25 325 465 40
$status.ForeColor = [Drawing.Color]::PeachPuff
$launch = Add-PulseControl Button 'Open Pulse' 25 378 219 42
$record = Add-PulseControl Button 'Record demo...' 262 378 227 42
foreach ($button in $launch, $record) {
    $button.BackColor = [Drawing.Color]::PeachPuff
    $button.ForeColor = [Drawing.Color]::Black
    $button.FlatStyle = 'Flat'
}
$record.BackColor = [Drawing.Color]::LightBlue
$previewTimer = New-Object Windows.Forms.Timer
$previewTimer.Interval = 250
$script:previewProcess = $null
function Close-PulsePreview {
    $previewTimer.Stop()
    if ($script:previewProcess) {
        try {
            if (!$script:previewProcess.HasExited) { $script:previewProcess.Kill() }
        } catch { } finally {
            $script:previewProcess.Dispose()
            $script:previewProcess = $null
        }
    }
    $launch.Enabled = $record.Enabled = $preview.Enabled = $true
}
$previewTimer.Add_Tick({
    $worker = $script:previewProcess
    if (!$worker) { return }
    if (!$worker.HasExited -and [DateTime]::UtcNow -lt $script:previewDeadline) { return }
    $exitStatus = if ($worker.HasExited) { $worker.ExitCode } else { 3 }
    Close-PulsePreview
    $status.Text = switch ($exitStatus) {
        0 { 'Camera check ended. Live pulse starts only after separate consent.' }
        2 { 'Camera check needs Python, Tk and OpenCV. You can use Windows Camera instead.' }
        default { 'Could not read the webcam. Check desktop camera access and close other video apps.' }
    }
})
$preview.Add_Click({
    $python = Get-Command python.exe -CommandType Application -All -ErrorAction SilentlyContinue |
        Where-Object { $_.Source -notmatch '[\\/]WindowsApps[\\/]' } | Select-Object -First 1
    if (!$python) {
        $status.Text = 'This check needs Python with OpenCV. Check framing in Windows Camera instead.'
        return
    }
    $question = 'Open a mirrored webcam preview on this PC for up to 30 seconds? Only you should be in view. No recording, network, pulse measurement or credits. Press Esc to close.'
    $answer = [Windows.Forms.MessageBox]::Show($form, $question, 'Mirage | Check camera', 'YesNo', 'Question', 'Button2')
    if ($answer -ne 'Yes') { return }
    try {
        $info = New-Object Diagnostics.ProcessStartInfo
        $info.FileName = $python.Source
        $info.WorkingDirectory = $root
        $info.Arguments = '-I -B tools/presage/preview.py --preview'
        $info.UseShellExecute = $false
        $info.CreateNoWindow = $true
        $info.EnvironmentVariables.Clear()
        foreach ($name in 'Path','SystemRoot','WINDIR','LOCALAPPDATA','TEMP','TMP') {
            $info.EnvironmentVariables[$name] = [Environment]::GetEnvironmentVariable($name)
        }
        $launch.Enabled = $record.Enabled = $preview.Enabled = $false
        $script:previewProcess = [Diagnostics.Process]::Start($info)
        $script:previewDeadline = [DateTime]::UtcNow.AddSeconds(36)
        $status.Text = 'Camera check only. Center your face and shoulders. Press Esc in the preview to finish.'
        $previewTimer.Start()
    } catch {
        Close-PulsePreview
        $status.Text = 'Could not open the local preview. Check Python and desktop OpenCV.'
    }
})
$form.Add_FormClosed({ Close-PulsePreview; $previewTimer.Dispose() })
if ($CameraCheck) {
    # Allow a fresh framing check alongside an idle Pulse server. This mode
    # cannot open a second server, unlock a key or start a measurement.
    foreach ($c in $register, $portal, $hint, $box, $remember, $credits, $launch, $record) {
        $c.Visible = $false
    }
    $form.Text = 'Mirage Pulse   |   Camera check'
    $form.ClientSize = New-Object Drawing.Size(515, 212)
    $title.Text = 'Camera check'
    $note.SetBounds(25, 68, 465, 68)
    $note.Text = 'Close other video apps first. Face a soft light and stay still. Look for 25 FPS or more. Close the preview before playing Live pulse.'
    $status.SetBounds(25, 143, 465, 58)
    $status.Text = 'Local only. No key, recording or credits. The camera is off.'
    $form.Add_Shown({ $form.Activate(); $preview.Select() })
    $form.ShowDialog() | Out-Null
    $form.Dispose()
    exit 0
}
$node = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
$saved = Test-Path -LiteralPath $store -PathType Leaf
if ($saved) {
    $hint.Text = 'Leave blank to use the saved key or paste a replacement'
    $remember.Checked = $true
    $status.Text = 'Uncheck Remember to forget the key on next launch.'
}
function Get-PulseKeyValue([string]$text) {
    # A pasted .env assignment or authorization header can include a label.
    # Remove recognized wrappers only. Never merge multiple lines or split a secret.
    $text = $text.Trim()
    $text = ($text -replace '^(?:PRESAGE_API_KEY\s*=|API[ _-]?Key\s*:|Authorization\s*:)\s*', '').Trim()
    $text = ($text -replace '^Bearer\s+', '').Trim()
    if ($text.Length -ge 2 -and ($text[0] -eq '"' -or $text[0] -eq "'") -and $text[0] -eq $text[-1]) {
        $text = $text.Substring(1, $text.Length - 2).Trim()
    }
    return $text
}
function Confirm-PulseSetup([string]$action) {
    if (!$credits.Checked) {
        $status.Text = 'Check your free credits first. Skip any paid upgrade.'
        return
    }
    $stage = 'input'
    try {
        $value = Get-PulseKeyValue $box.Text
        if (!$box.Text.Trim() -and $saved) {
            $stage = 'read'
            $secured = ConvertTo-SecureString -String ([IO.File]::ReadAllText($store).Trim())
            $value = [Net.NetworkCredential]::new('', $secured).Password
        }
        if (!$value) {
            $status.Text = 'The key box is empty. Copy your key and press Ctrl+V here.'
            $box.Focus() | Out-Null
            return
        }
        if ($value -match '\s|\p{Cf}|\p{Cc}|^https?://|^replace_with_your_own_key$|\*{3}|\u2022|\u2026') {
            $status.Text = 'Use the portal Copy button for the full key. Remove any spaces or extra lines.'
            $box.Focus() | Out-Null
            $box.SelectAll()
            return
        }
        if ($remember.Checked -and (!$saved -or $box.Text.Trim())) {
            # ConvertFrom-SecureString uses Windows DPAPI for the current user.
            $stage = 'protect'
            $secured = ConvertTo-SecureString -String $value -AsPlainText -Force
            $encrypted = ConvertFrom-SecureString -SecureString $secured
            $stage = 'save'
            [IO.File]::WriteAllText($store, $encrypted)
        } elseif (!$remember.Checked -and $saved -and !$script:preserveSaved) {
            $stage = 'forget'
            [IO.File]::Delete($store)
        }
    } catch {
        # Saving is optional. Never fall back to a plaintext credential file.
        if ($stage -eq 'protect' -or $stage -eq 'save') {
            $script:preserveSaved = $true
            $remember.Checked = $false
            $why = if ($stage -eq 'protect') { 'Windows encryption unavailable.' } else { 'Cannot write the key file.' }
            $status.Text = "$why Remember is off. Click again for this session only."
        } elseif ($stage -eq 'read') {
            $status.Text = 'Cannot unlock the saved key. Paste your portal key manually.'
        } elseif ($stage -eq 'forget') {
            $status.Text = 'Could not forget the stored key. Check .presage.local permissions.'
        } else {
            $status.Text = 'Could not read the key box. Paste the full value again.'
        }
        return
    }
    $script:credential = $value
    $box.Clear()
    $form.Tag = $action
    $form.DialogResult = 'OK'
}
$launch.Add_Click({ Confirm-PulseSetup 'play' })
$record.Add_Click({ Confirm-PulseSetup 'record' })
$form.Add_Shown({ $form.Activate(); $box.Select() })
$choice = $form.ShowDialog()
$mode = $form.Tag
$form.Dispose()
if ($choice -ne 'OK') { exit 0 }

# This wrapper runs in a dedicated process. Never export to the user profile.
try {
    $env:PRESAGE_API_KEY = $script:credential
    $env:MIRAGE_PRESAGE_FREE = 'yes'
    $script:credential = $null
    if ($mode -eq 'record') {
        & $node tools/presage/record.mjs
    } else {
        & $node tools/presage/server.mjs --open
    }
    $code = $LASTEXITCODE
} finally {
    $env:PRESAGE_API_KEY = $null
    $env:MIRAGE_PRESAGE_FREE = $null
}
exit $code
