param([switch]$SansNavigateur, [switch]$Laboratoire)
$ErrorActionPreference = 'Stop'
$portAxone = if ($Laboratoire) { 8766 } else { 8765 }
$urlAxone = "http://127.0.0.1:$portAxone"

# Une session de la version précédente peut encore piloter un calcul NEURON.
if ($Laboratoire) {
    $trouveAxone = $false
    foreach ($candidat in (@(8766..8775) + @(8876..8885))) {
        $portAxone = $candidat
        $urlAxone = "http://127.0.0.1:$portAxone"
        # WSL peut écouter sur un port que Windows réserve et refuse de relayer.
        $sonde = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $portAxone)
        try {
            $sonde.Start()
            $trouveAxone = $true
            break
        } catch {
            if ($_.Exception.GetBaseException().SocketErrorCode -eq [Net.Sockets.SocketError]::AccessDenied) { continue }
        } finally { $sonde.Stop() }
        try {
            $existant = Invoke-RestMethod "$urlAxone/api/sante" -TimeoutSec 2
            if ($existant.service -eq 'axone-3d' -and $existant.questions_etude -eq 1) { $trouveAxone = $true; break }
        } catch { continue }
    }
    if (-not $trouveAxone) { throw "Aucun port local disponible pour Axone." }
}

function Test-Axone {
    try {
        $etat = Invoke-RestMethod -Uri "$urlAxone/api/sante" -TimeoutSec 2
        return $etat.service -eq 'axone-3d' -and $etat.protocole -eq 1 -and (-not $Laboratoire -or $etat.questions_etude -eq 1)
    } catch { return $false }
}

if (-not (Test-Axone)) {
    $journalAxone = Join-Path $env:TEMP "axone-$portAxone.log"
    $argsAxone = '-d Ubuntu-22.04 --cd "' + $PSScriptRoot + '" -- bash scientifique/demarrer-serveur.sh ' + $portAxone + ' "' + $journalAxone + '"'
    $processusAxone = Start-Process -FilePath 'wsl.exe' -ArgumentList $argsAxone -WindowStyle Hidden -PassThru
    $pret = $false
    for ($i = 0; $i -lt 30; $i++) {
        if (Test-Axone) { $pret = $true; break }
        if ($processusAxone.HasExited) { break }
        Start-Sleep -Milliseconds 400
    }
    if (-not $pret) { throw "Axone n'a pas pu demarrer. Voir $journalAxone" }
}
$destinationAxone = if ($Laboratoire) { "$urlAxone/laboratoire.html" } else { "$urlAxone/3d/" }
if (-not $SansNavigateur) { Start-Process $destinationAxone }
Write-Output $destinationAxone
