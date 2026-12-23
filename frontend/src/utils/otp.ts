/**
 * Extract a likely OTP / verification code (4-8 digits) from email subject and text.
 */
export function extractOtpCode(subject?: string, text?: string): string | null {
  const combined = `${subject || ''}\n${text || ''}`;
  if (!combined.trim()) return null;

  // Strip URLs and email addresses to avoid false positives from IDs/ports
  const cleaned = combined
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\S+@\S+\.\S+/g, ' ');

  // 1. High-confidence patterns near OTP / verification keywords
  const keywordRegex =
    /(?:otp|code|pin|token|passcode|verification|verify|security|confirm|mã(?:\s+xác\s+(?:minh|thực|nhận))?|xác\s+(?:minh|thực)|验证码|校验码|动态码)[^\d\n]{0,24}\b(\d{4,8})\b/i;
  const keywordMatch = cleaned.match(keywordRegex);
  if (keywordMatch?.[1] && !isLikelyYear(keywordMatch[1])) {
    return keywordMatch[1];
  }

  // 2. Code followed by verification keyword (e.g. "123456 is your verification code")
  const reverseRegex =
    /\b(\d{4,8})\b[^\d\n]{0,24}(?:is your|là mã|for your|verification|verify|otp|code|mã xác|验证码)/i;
  const reverseMatch = cleaned.match(reverseRegex);
  if (reverseMatch?.[1] && !isLikelyYear(reverseMatch[1])) {
    return reverseMatch[1];
  }

  // 3. Standalone 6-digit code in subject (very common format)
  if (subject) {
    const subjectMatch = subject.match(/(?:^|[\s:\[\(#-])(\d{6})(?:$|[\s\]\).,-])/);
    if (subjectMatch?.[1]) {
      return subjectMatch[1];
    }
  }

  return null;
}

function isLikelyYear(code: string): boolean {
  if (code.length !== 4) return false;
  const num = Number(code);
  return num >= 1990 && num <= 2099;
}

/**
 * Play a soft notification chime using Web Audio API (no external audio assets needed).
 */
export function playNotificationSound(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.12);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.12, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.26);

    osc.onended = () => {
      ctx.close().catch(() => {});
    };
  } catch {
    // Ignore autoplay / audio context restrictions
  }
}

/**
 * Build and download an RFC 5322 .eml file from an Email object.
 */
export function downloadEmailAsEml(email: Email): void {
  const boundary = `----=_ZMail_${Date.now().toString(16)}`;
  const dateHeader = new Date(email.receivedAt * 1000).toUTCString();
  const fromHeader = email.fromName
    ? `"${email.fromName.replace(/"/g, '\\"')}" <${email.fromAddress}>`
    : email.fromAddress;

  const lines: string[] = [
    `From: ${fromHeader}`,
    `To: ${email.toAddress}`,
    `Subject: ${email.subject || '(No Subject)'}`,
    `Date: ${dateHeader}`,
    'MIME-Version: 1.0',
  ];

  if (email.htmlContent && email.textContent) {
    lines.push(`Content-Type: multipart/alternative; boundary="${boundary}"`, '');
    lines.push(
      `--${boundary}`,
      'Content-Type: text/plain; charset=UTF-8',
      '',
      email.textContent,
      `--${boundary}`,
      'Content-Type: text/html; charset=UTF-8',
      '',
      email.htmlContent,
      `--${boundary}--`
    );
  } else if (email.htmlContent) {
    lines.push('Content-Type: text/html; charset=UTF-8', '', email.htmlContent);
  } else {
    lines.push('Content-Type: text/plain; charset=UTF-8', '', email.textContent || '');
  }

  const blob = new Blob([lines.join('\r\n')], { type: 'message/rfc822;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const safeName = (email.subject || email.id)
    .replace(/[<>:"/\\|?*]+/g, '_')
    .slice(0, 60);

  const link = document.createElement('a');
  link.href = url;
  link.download = `${safeName}.eml`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
