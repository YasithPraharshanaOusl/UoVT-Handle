export default function LoginForm() {
    return `
        <h2>Log in</h2>
        <p class="auth-intro">Use your username and password to open your learning space.</p>
        <form action="/account/login" method="POST">
            <div class="form-group">
                <label for="username">Username</label>
                <input type="text" id="username" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" autofocus required>
            </div>
            <div class="form-group">
                <div class="label-row">
                    <label for="password">Password</label>
                    <a class="field-link" href="/account/forgot-password">Forgot password?</a>
                </div>
                <div class="password-field">
                    <input type="password" id="password" name="password" autocomplete="current-password" required>
                    <button type="button" class="password-toggle" data-password-toggle aria-controls="password" aria-label="Show password" aria-pressed="false">Show</button>
                </div>
            </div>
            <label class="trust-device-option">
                <input type="checkbox" name="trustDevice" value="yes">
                <span>Keep me signed in on this device for 30 days</span>
            </label>
            <button type="submit">Log in</button>
        </form>
        <p class="auth-switch">New to UoVT Learning Space? <a href="/account/signup">Create an account</a></p>
        <script src="/js/auth-form.js" defer></script>
    `;
}
