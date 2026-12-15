# 此窗口只接收服务列表和公开信息，不读取已有密钥。
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[Windows.Forms.Application]::EnableVisualStyles()
$data = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd())) | ConvertFrom-Json
$form = New-Object Windows.Forms.Form
$form.Text = 'EchoTranslate   /   在线翻译设置'
$form.StartPosition = 'CenterScreen'
$form.FormBorderStyle = 'FixedDialog'
$form.MaximizeBox = $false
$form.MinimizeBox = $false
$form.ClientSize = [Drawing.Size]::new(568, 522)
$form.BackColor = [Drawing.Color]::White
$form.ForeColor = [Drawing.Color]::FromArgb(28, 44, 75)
$form.Font = [Drawing.Font]::new('Microsoft YaHei UI', 10)
$form.AutoScaleMode = 'Dpi'

function New-Field($type, $x, $y, $w, $h, $text) {
    $item = New-Object ("Windows.Forms." + $type)
    $item.SetBounds($x,$y,$w,$h)
    $item.Text = $text
    if ($type -eq 'ComboBox') { $item.DropDownStyle = 'DropDownList' }
    if ($type -eq 'Button') { $item.FlatStyle = 'Flat' }
    $form.Controls.Add($item)
    return $item
}
function Add-Caption($y, $text) {
    $null = New-Field 'Label' 26 $y 516 25 $text
}
Add-Caption 20 '已保存的服务     ·     原密钥不会在这里显示'
$list = New-Field 'ComboBox' 26 48 414 30 ''
$delete = New-Field 'Button' 452 46 90 32 '删除'
foreach ($p in $data.saved) { $null = $list.Items.Add($p.name + '   /   ' + $p.model) }
if ($list.Items.Count -eq 0) {
    $null = $list.Items.Add('还没有保存过服务')
    $delete.Enabled = $false
}
$list.SelectedIndex = 0
Add-Caption 102 '添加或更新服务'
$choice = New-Field 'ComboBox' 26 130 516 30 ''
foreach ($p in $data.presets) { $null = $choice.Items.Add($p.name) }
Add-Caption 177 '基础地址   Base URL    ·    请核对服务商域名'
$address = New-Field 'TextBox' 26 204 516 30 ''
Add-Caption 249 '模型 ID    ·    按服务商提供的名称填写'
$model = New-Field 'TextBox' 26 276 516 30 ''
Add-Caption 322 'API 密钥    ·    每个平台使用自己的密钥'
$key = New-Field 'TextBox' 26 349 516 30 ''
$key.UseSystemPasswordChar = $true
$key.MaxLength = 2048
Add-Caption 400 '密钥用当前 Windows 账户加密。保存后，回到网页点「重新检测」。'
if ($data.migrated) { Add-Caption 427 '已从 v1.2 迁移密钥，可以直接关闭窗口。' }
$cancel = New-Field 'Button' 296 461 106 38 '关闭'
$cancel.DialogResult = 'Cancel'
$form.CancelButton = $cancel
$save = New-Field 'Button' 414 461 128 38 '加密保存'
$save.BackColor = [Drawing.Color]::FromArgb(64, 84, 205)
$save.ForeColor = [Drawing.Color]::White
$choice.Add_SelectedIndexChanged({
    $p = $data.presets[$choice.SelectedIndex]
    $address.ReadOnly = [bool]$p.base
    $address.Text = [string]$p.base
    $model.Text = [string]$p.model
    $key.Clear()
})
$address.Add_TextChanged({ $key.Clear() })
$choice.SelectedIndex = 0
$delete.Add_Click({
    $p = $data.saved[$list.SelectedIndex]
    if ([Windows.Forms.MessageBox]::Show($form,('确认删除 ' + $p.name + ' 的这条配置？'),'删除配置','YesNo','Warning') -eq 'Yes') {
        $form.Tag = @{remove=$p.id}
        $form.Close()
    }
})
$save.Add_Click({
    if (!$key.Text.Trim() -or !$model.Text.Trim() -or !$address.Text.Trim()) {
        $null = [Windows.Forms.MessageBox]::Show($form,'请填好地址、模型 ID 和密钥。','还缺少信息')
        return
    }
    $uri = $null
    if (![Uri]::TryCreate($address.Text, 'Absolute', [ref]$uri) -or $uri.Scheme -ne 'https' -or $uri.UserInfo -or $uri.Query -or $uri.Fragment -or $address.Text.Contains($key.Text.Trim())) {
        $null = [Windows.Forms.MessageBox]::Show($form,'请填写不含密钥和查询参数的 HTTPS 地址。','请检查基础地址')
        return
    }
    $message = '确认将密钥用于以下主机？请只使用可信的服务。' + [Environment]::NewLine + $uri.Authority + [Environment]::NewLine + 'DeepSeek 和 OpenAI 预设会替换同名配置。其他服务按地址、协议和模型更新。'
    if ([Windows.Forms.MessageBox]::Show($form,$message,'核对地址','OKCancel','Question') -eq 'OK') {
        $form.Tag = @{index=$choice.SelectedIndex; base=$address.Text; model=$model.Text; key=$key.Text}
        $form.Close()
    }
})
$null = $form.ShowDialog()
if ($form.Tag) {
    $json = ConvertTo-Json -Compress -InputObject $form.Tag
    [Console]::Write([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($json)))
}
$form.Dispose()
