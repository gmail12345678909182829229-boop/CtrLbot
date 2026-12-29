/** Two ways for a page to reach the encoded sound: the standard one, then the older one of Chrome. */
export const standard = 'RTCRtpScriptTransform' in window
export const older = !standard && 'RTCRtpSender' in window && 'createEncodedStreams' in RTCRtpSender.prototype

/** Safari, and every browser of an iPhone. */
export const webkit = /AppleWebKit/.test(navigator.userAgent) && !/Chrome\/|Android/.test(navigator.userAgent)

/** Without this, Discord refuses the call: voice channels must be encrypted end to end. */
export const canCall = (): boolean => 'RTCPeerConnection' in window && !!navigator.mediaDevices && (standard || older)

/** iPhones only follow their own volume buttons. */
export const canSetVolume = (): boolean => {
  const audio = new Audio()
  audio.volume = 0.5
  return audio.volume === 0.5
}

export const canChooseOutput = (): boolean => 'setSinkId' in HTMLAudioElement.prototype
