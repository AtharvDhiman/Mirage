# Windows PowerShell 5.1. No key is accepted as a command-line argument.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[Windows.Forms.Application]::EnableVisualStyles()
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$store = Join-Path $root '.presage.local'
Set-Location -LiteralPath $root
if (!(Test-Path -LiteralPath 'dist/index.html') -or !(Test-Path -LiteralPath 'tools/presage/node_modules/@smartspectra/node-sdk')) {
    Write-Warning 'Follow docs/PULSE.md to build Mirage and install the local SDK first.'
    exit 1
}
$node = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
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
$title = Add-PulseControl Label 'Connect SmartSpectra' 24 18 460 38
$title.Font = New-Object Drawing.Font('Segoe UI', 17)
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
$remember = Add-PulseControl CheckBox 'Remember this key encrypted for my Windows account' 25 177 465 30
$credits = Add-PulseControl CheckBox 'I checked my account and have enough free credits' 25 210 465 30
$note = Add-PulseControl Label 'Camera stays off until you consent in Live pulse. Presage shares measurements with Anthropic. Check credits before each use.' 25 252 460 70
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
$saved = Test-Path -LiteralPath $store -PathType Leaf
if ($saved) {
    $hint.Text = 'Leave blank to use the saved key or paste a replacement'
    $remember.Checked = $true
    $status.Text = 'Uncheck Remember to forget the key on next launch.'
}
function Confirm-PulseSetup([string]$action) {
    if (!$credits.Checked) {
        $status.Text = 'Check your free credits first. Skip any paid upgrade.'
        return
    }
    try {
        $value = $box.Text.Trim()
        if (!$value -and $saved) {
            $secured = ConvertTo-SecureString ([IO.File]::ReadAllText($store).Trim())
            $value = [Net.NetworkCredential]::new('', $secured).Password
        }
        if (!$value -or $value -match '\s|^PRESAGE_API_KEY=|^replace_with_your_own_key$') {
            $status.Text = 'Paste just the API key, without a label or spaces.'
            return
        }
        if ($remember.Checked -and (!$saved -or $box.Text.Trim())) {
            # ConvertFrom-SecureString uses Windows DPAPI for the current user.
            $secured = ConvertTo-SecureString $value -AsPlainText -Force
            [IO.File]::WriteAllText($store, (ConvertFrom-SecureString $secured))
        } elseif (!$remember.Checked -and $saved) {
            [IO.File]::Delete($store)
        }
        $script:credential = $value
        $box.Clear()
        $form.Tag = $action
        $form.DialogResult = 'OK'
    } catch {
        $status.Text = 'Could not use the protected file. Paste a fresh key and try again.'
    }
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
