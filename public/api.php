<?php
// Discord refuses bot tokens sent with a browser User-Agent, and pages cannot change theirs.
// This passes each call on with the User-Agent Discord asks bots to use. It stores and logs nothing.
header('Content-Type: application/json');
header('X-Relay: 1');
header('Cache-Control: no-store');

function fail($status, $message) {
    http_response_code($status);
    exit(json_encode(['code' => 0, 'message' => $message]));
}

$site = $_SERVER['HTTP_SEC_FETCH_SITE'] ?? '';
if ($_SERVER['REQUEST_METHOD'] !== 'POST' || ($site !== '' && $site !== 'same-origin')) fail(403, 'Forbidden');
if (!function_exists('curl_init')) fail(500, 'The PHP curl extension is missing on this host');

$method = $_SERVER['HTTP_X_RELAY_METHOD'] ?? '';
$path = $_SERVER['HTTP_X_RELAY_PATH'] ?? '';
$token = $_SERVER['HTTP_X_RELAY_TOKEN'] ?? '';
$type = $_SERVER['HTTP_X_RELAY_TYPE'] ?? '';
// A voice message: pages may not read Discord's files themselves. No token goes with it.
$note = $method === 'GET' && preg_match('~^/attachments/\d+/\d+/voice-message\.ogg\?[\w=&]+$~D', $path);
if (!$note && (!in_array($method, ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], true)
    || !preg_match('~^/[\w@/:%.\~-]+(\?[\w=&%.\~+!\'()*-]*)?$~D', $path) || strpos($path, '..') !== false
    || !preg_match('~^[\w.-]{1,200}$~D', $token)
    || preg_match('~[\r\n]~', $type))) fail(400, 'Bad request');

$host = preg_replace('~[^\w.:-]~', '', $_SERVER['HTTP_HOST'] ?? 'localhost');
$headers = ['Authorization: Bot ' . $token, "User-Agent: DiscordBot (https://$host, 1.0.0)", 'Expect:'];
if ($type !== '') $headers[] = 'Content-Type: ' . $type;
$reason = $_SERVER['HTTP_X_RELAY_REASON'] ?? '';
if (preg_match('~^[\w%.!\~*\'()-]{1,3000}$~D', $reason)) $headers[] = 'X-Audit-Log-Reason: ' . $reason;

if ($note) $headers = [];
$curl = curl_init(($note ? 'https://cdn.discordapp.com' : 'https://discord.com/api/v10') . $path);
curl_setopt_array($curl, [
    CURLOPT_CUSTOMREQUEST => $method,
    CURLOPT_HTTPHEADER => $headers,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_FOLLOWLOCATION => false,
    CURLOPT_TIMEOUT => 60,
]);
if ($method !== 'GET') curl_setopt($curl, CURLOPT_POSTFIELDS, file_get_contents('php://input'));
if ($note) curl_setopt_array($curl, [CURLOPT_NOPROGRESS => false, CURLOPT_PROGRESSFUNCTION => function ($c, $all, $now) { return max($all, $now) > 26000000 ? 1 : 0; }]);
$body = curl_exec($curl);
if ($body === false) fail(502, 'Discord unreachable');
http_response_code(curl_getinfo($curl, CURLINFO_RESPONSE_CODE));
if ($note) header('Content-Type: application/octet-stream');
echo $body;
