import "./styles/PasswordDialog.css"
import { useEffect, useState } from "react"

export default function PasswordDialog({ open, ssid, errorMessage, onCancel, onSubmit, submitting = false }) {
    const [password, setPassword] = useState("")
    const [showPassword, setShowPassword] = useState(false)

    useEffect(() => {
        if (open) {
            setPassword("")
            setShowPassword(false)
        }
    }, [open, ssid])

    if (!open) {
        return null
    }

    return (
        <div className="password-dialog-backdrop" role="presentation" onClick={onCancel}>
            <div className="password-dialog" role="dialog" aria-modal="true" aria-labelledby="password-dialog-title" onClick={(event) => event.stopPropagation()}>
                <div className="password-dialog-title" id="password-dialog-title">Enter WiFi password</div>
                <div className="password-dialog-ssid">{ssid}</div>
                {errorMessage && <div className="password-dialog-error">{errorMessage}</div>}

                <form
                    className="password-dialog-form"
                    onSubmit={(event) => {
                        event.preventDefault()
                        onSubmit(password)
                    }}
                >
                    <div className="password-dialog-input-wrap">
                        <input
                            className="password-dialog-input"
                            type={showPassword ? "text" : "password"}
                            value={password}
                            onChange={(event) => setPassword(event.target.value)}
                            placeholder="Password"
                            autoFocus
                        />
                        <button
                            type="button"
                            className="password-dialog-toggle"
                            onClick={() => setShowPassword((visible) => !visible)}
                            aria-label={showPassword ? "Hide password" : "Show password"}
                            aria-pressed={showPassword}
                            title={showPassword ? "Hide password" : "Show password"}
                        >
                            {showPassword ? (
                                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
                                    <path d="M3 3l18 18" />
                                    <path d="M10.6 5.1A10.8 10.8 0 0 1 12 5c5.5 0 9.5 5 10 6.4a12.5 12.5 0 0 1-2.9 3.7" />
                                    <path d="M6.4 6.7A13.1 13.1 0 0 0 2 11.4C2.5 12.8 6.5 18 12 18a10.7 10.7 0 0 0 4.3-.9" />
                                    <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
                                </svg>
                            ) : (
                                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
                                    <path d="M2 12c.5-1.4 4.5-6.5 10-6.5s9.5 5.1 10 6.5c-.5 1.4-4.5 6.5-10 6.5S2.5 13.4 2 12z" />
                                    <circle cx="12" cy="12" r="3" />
                                </svg>
                            )}
                        </button>
                    </div>

                    <div className="password-dialog-actions">
                        <button type="button" className="password-dialog-button secondary" onClick={onCancel} disabled={submitting}>
                            Cancel
                        </button>
                        <button type="submit" className="password-dialog-button primary" disabled={submitting || !password.trim()}>
                            {submitting ? "Connecting..." : "Connect"}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    )
}