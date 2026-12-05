import { Alert, Box, Button, Card, Center, Code, Divider, PasswordInput, PinInput, SimpleGrid, Stack, Text, TextInput, Title } from '@mantine/core';
import { useMutation } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { useState, type FormEvent } from 'react';
import { cs, PASSWORD_MIN_LENGTH, type LoginResult, type SessionTokens } from '@mtsales/shared';
import { Logo } from '../components/Logo';
import { isCancelled, loginWithPasskey, passkeysSupported } from '../lib/passkeys';
import { session } from '../lib/session';
import { errorMessage, isSessionExpired, useTRPC } from '../lib/trpc';

/** Kroky přihlášení. Tokeny drží jen paměť (ne URL, ne úložiště prohlížeče). */
type Step =
  | { kind: 'credentials' }
  | { kind: 'changePassword'; token: string }
  | { kind: 'totpSetup'; token: string; uri?: string; secret?: string }
  | { kind: 'recoveryCodes'; codes: string[]; tokens: SessionTokens }
  | { kind: 'totp'; token: string; recovery: boolean };

export const DEVICE_NAME = (() => {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Prohlížeč';
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : '';
  return [browser, os].filter(Boolean).join(' – ');
})();

export function LoginPage() {
  const [step, setStep] = useState<Step>({ kind: 'credentials' });
  const [error, setError] = useState<string | null>(null);

  const next = (r: LoginResult) => {
    setError(null);
    if (r.status === 'password_change_required') setStep({ kind: 'changePassword', token: r.onboardingToken });
    else if (r.status === 'totp_setup_required') setStep({ kind: 'totpSetup', token: r.onboardingToken });
    else setStep({ kind: 'totp', token: r.challengeToken, recovery: false });
  };
  const fail = (e: unknown) => {
    if (isSessionExpired(e)) setStep({ kind: 'credentials' });
    setError(errorMessage(e));
  };

  return (
    <Center mih="100dvh" p="md" bg="gray.0">
      <Stack w="100%" maw={440} gap="lg">
        <Center>
          <Logo size="lg" />
        </Center>
        {error && (
          <Alert color="red" variant="light" role="alert">
            {error}
          </Alert>
        )}
        <Card withBorder padding="lg" radius="lg">
          {step.kind === 'credentials' && <CredentialsStep onResult={next} onError={fail} />}
          {step.kind === 'changePassword' && <ChangePasswordStep token={step.token} onResult={next} onError={fail} />}
          {step.kind === 'totpSetup' && (
            <TotpSetupStep
              step={step}
              onUpdate={setStep}
              onDone={(codes, tokens) => setStep({ kind: 'recoveryCodes', codes, tokens })}
              onError={fail}
            />
          )}
          {step.kind === 'recoveryCodes' && <RecoveryCodesStep codes={step.codes} tokens={step.tokens} />}
          {step.kind === 'totp' && (
            <TotpStep
              token={step.token}
              recovery={step.recovery}
              onToggle={() => setStep({ ...step, recovery: !step.recovery })}
              onError={fail}
            />
          )}
        </Card>
      </Stack>
    </Center>
  );
}

function CredentialsStep(props: { onResult: (r: LoginResult) => void; onError: (e: unknown) => void }) {
  const trpc = useTRPC();
  const login = useMutation(trpc.auth.login.mutationOptions());
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const passkey = useMutation({
    mutationFn: () => loginWithPasskey(DEVICE_NAME),
    onSuccess: (tokens) => session.signIn(tokens),
    onError: (e) => {
      if (!isCancelled(e)) props.onError(e);
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    login.mutate({ email, password, deviceName: DEVICE_NAME }, { onSuccess: props.onResult, onError: props.onError });
  };
  return (
    <form onSubmit={submit}>
      <Stack>
        <Title order={2}>{cs.auth.title}</Title>
        {passkeysSupported() && (
          <>
            <Button variant="light" size="md" fullWidth loading={passkey.isPending} onClick={() => passkey.mutate()}>
              {cs.auth.passkeyLogin}
            </Button>
            <Divider label={cs.auth.passkeyOr} labelPosition="center" />
          </>
        )}
        <TextInput
          label={cs.auth.email}
          type="email"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.currentTarget.value)}
          required
        />
        <PasswordInput
          label={cs.auth.password}
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.currentTarget.value)}
          required
        />
        <Button type="submit" loading={login.isPending} fullWidth size="md">
          {cs.auth.login}
        </Button>
      </Stack>
    </form>
  );
}

function ChangePasswordStep(props: { token: string; onResult: (r: LoginResult) => void; onError: (e: unknown) => void }) {
  const trpc = useTRPC();
  const change = useMutation(trpc.auth.changeInitialPassword.mutationOptions());
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const ok = pw.length >= PASSWORD_MIN_LENGTH && pw === pw2;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (ok) change.mutate({ onboardingToken: props.token, newPassword: pw }, { onSuccess: props.onResult, onError: props.onError });
  };
  return (
    <form onSubmit={submit}>
      <Stack>
        <Title order={2}>{cs.auth.changePasswordTitle}</Title>
        <Text c="dimmed" size="sm">
          {cs.auth.changePasswordHint}
        </Text>
        <PasswordInput
          label={cs.auth.newPassword}
          autoComplete="new-password"
          value={pw}
          onChange={(e) => setPw(e.currentTarget.value)}
          error={pw.length > 0 && pw.length < PASSWORD_MIN_LENGTH ? `Alespoň ${PASSWORD_MIN_LENGTH} znaků.` : null}
        />
        <PasswordInput
          label={cs.auth.newPasswordRepeat}
          autoComplete="new-password"
          value={pw2}
          onChange={(e) => setPw2(e.currentTarget.value)}
          error={pw2.length > 0 && pw !== pw2 ? cs.auth.passwordsDontMatch : null}
        />
        <Button type="submit" loading={change.isPending} disabled={!ok} fullWidth size="md">
          {cs.common.continue}
        </Button>
      </Stack>
    </form>
  );
}

function TotpSetupStep(props: {
  step: Extract<Step, { kind: 'totpSetup' }>;
  onUpdate: (s: Step) => void;
  onDone: (codes: string[], tokens: SessionTokens) => void;
  onError: (e: unknown) => void;
}) {
  const trpc = useTRPC();
  const start = useMutation(trpc.auth.totpSetupStart.mutationOptions());
  const confirm = useMutation(trpc.auth.totpSetupConfirm.mutationOptions());
  const [code, setCode] = useState('');
  const { step } = props;

  if (!step.uri) {
    return (
      <Stack>
        <Title order={2}>{cs.auth.totpSetupTitle}</Title>
        <Text c="dimmed" size="sm">
          Budete potřebovat aplikaci Microsoft Authenticator v telefonu. Nejpohodlnější je první přihlášení udělat na
          počítači a QR kód naskenovat telefonem.
        </Text>
        <Button
          loading={start.isPending}
          fullWidth
          size="md"
          onClick={() =>
            start.mutate(
              { onboardingToken: step.token },
              { onSuccess: (r) => props.onUpdate({ ...step, uri: r.otpauthUri, secret: r.secret }), onError: props.onError },
            )
          }
        >
          {cs.common.continue}
        </Button>
      </Stack>
    );
  }

  const submit = (value: string) =>
    confirm.mutate(
      { onboardingToken: step.token, code: value, deviceName: DEVICE_NAME },
      {
        onSuccess: (r) => props.onDone(r.recoveryCodes, r.session),
        onError: (e) => {
          setCode('');
          props.onError(e);
        },
      },
    );

  return (
    <Stack>
      <Title order={2}>{cs.auth.totpSetupTitle}</Title>
      <Text c="dimmed" size="sm">
        {cs.auth.totpSetupHint}
      </Text>
      <Center p="sm" bg="white">
        <QRCodeSVG value={step.uri} size={200} marginSize={2} title="QR kód pro Microsoft Authenticator" />
      </Center>
      <Box>
        <Text size="sm" c="dimmed">
          {cs.auth.totpSecretManual}
        </Text>
        <Code block fz="md" data-testid="totp-secret">
          {step.secret}
        </Code>
      </Box>
      <Text size="sm" fw={600}>
        {cs.auth.totpCode}
      </Text>
      <PinInput
        length={6}
        type="number"
        oneTimeCode
        value={code}
        onChange={setCode}
        onComplete={submit}
        aria-label={cs.auth.totpCode}
        disabled={confirm.isPending}
      />
      <Button loading={confirm.isPending} disabled={code.length !== 6} onClick={() => submit(code)} fullWidth size="md">
        {cs.common.continue}
      </Button>
    </Stack>
  );
}

function RecoveryCodesStep({ codes, tokens }: { codes: string[]; tokens: SessionTokens }) {
  return (
    <Stack>
      <Title order={2}>{cs.auth.recoveryCodesTitle}</Title>
      <Alert color="yellow" variant="light">
        {cs.auth.recoveryCodesHint}
      </Alert>
      <SimpleGrid cols={2} spacing="xs">
        {codes.map((c) => (
          <Code key={c} fz="md" data-testid="recovery-code">
            {c}
          </Code>
        ))}
      </SimpleGrid>
      <Button onClick={() => session.signIn(tokens)} fullWidth size="md">
        {cs.auth.recoveryCodesDone}
      </Button>
    </Stack>
  );
}

function TotpStep(props: { token: string; recovery: boolean; onToggle: () => void; onError: (e: unknown) => void }) {
  const trpc = useTRPC();
  const verify = useMutation(trpc.auth.totpVerify.mutationOptions());
  const [value, setValue] = useState('');
  const valid = props.recovery ? value.replace('-', '').length === 10 : value.length === 6;
  const submit = (v = value) =>
    verify.mutate(
      { challengeToken: props.token, deviceName: DEVICE_NAME, ...(props.recovery ? { recoveryCode: v } : { code: v }) },
      {
        onSuccess: (tokens) => session.signIn(tokens),
        onError: (e) => {
          setValue('');
          props.onError(e);
        },
      },
    );
  return (
    <Stack>
      <Title order={2}>{cs.auth.totpTitle}</Title>
      <Text c="dimmed" size="sm">
        {props.recovery ? 'Zadejte jeden ze záložních kódů.' : cs.auth.totpHint}
      </Text>
      {props.recovery ? (
        <TextInput
          label={cs.auth.recoveryCode}
          value={value}
          onChange={(e) => setValue(e.currentTarget.value.trim())}
          autoComplete="one-time-code"
          autoFocus
        />
      ) : (
        <PinInput
          length={6}
          type="number"
          oneTimeCode
          autoFocus
          value={value}
          onChange={setValue}
          onComplete={(v) => submit(v)}
          aria-label={cs.auth.totpCode}
          disabled={verify.isPending}
        />
      )}
      <Button loading={verify.isPending} disabled={!valid} onClick={() => submit()} fullWidth size="md">
        {cs.auth.login}
      </Button>
      <Button
        variant="subtle"
        onClick={() => {
          setValue('');
          props.onToggle();
        }}
      >
        {props.recovery ? cs.auth.useTotpCode : cs.auth.useRecoveryCode}
      </Button>
    </Stack>
  );
}
