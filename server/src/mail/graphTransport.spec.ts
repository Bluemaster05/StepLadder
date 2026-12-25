import { createMailTransport } from './mailConfig';

const fetchMock = vi.fn<typeof fetch>();

const transport = (clientSecret: string | null = 'shh') => {
  const made = createMailTransport({
    graph: { tenantId: 'school.edu', clientId: 'app-1', clientSecret },
    host: null,
    port: 587,
    secure: false,
    user: null,
    pass: null,
    from: '',
    timeZone: 'UTC',
  });
  if (!made) throw new Error('No transport');
  return made;
};
const message = {
  from: 'StepLadder <labs@school.edu>',
  to: 'ada@school.edu',
  subject: 'Hello',
  html: '<p>Hi</p>',
  text: 'Hi there',
};
const token = () => Response.json({ access_token: 'tok', expires_in: 3600 });
const accepted = () => new Response(null, { status: 202 });

describe('GraphTransport', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("signs in as the app and sends the message from the From address's mailbox", async () => {
    fetchMock.mockResolvedValueOnce(token()).mockResolvedValueOnce(accepted());

    await transport().sendMail(message);

    const [tokenUrl, tokenRequest] = fetchMock.mock.calls[0];
    expect(tokenUrl).toBe(
      'https://login.microsoftonline.com/school.edu/oauth2/v2.0/token',
    );
    expect(Object.fromEntries(tokenRequest?.body as URLSearchParams)).toEqual({
      client_id: 'app-1',
      client_secret: 'shh',
      scope: 'https://graph.microsoft.com/.default',
      grant_type: 'client_credentials',
    });

    const [url, request] = fetchMock.mock.calls[1];
    expect(url).toBe(
      'https://graph.microsoft.com/v1.0/users/labs%40school.edu/sendMail',
    );
    expect(request?.headers).toEqual({
      Authorization: 'Bearer tok',
      'Content-Type': 'text/plain',
    });
    const mime = Buffer.from(request?.body as string, 'base64').toString();
    expect(mime).toContain('To: ada@school.edu');
    expect(mime).toContain('Subject: Hello');
    expect(mime).toContain('<p>Hi</p>');
    expect(mime).toContain('Hi there');
  });

  it('keeps the token between emails, and signs in again when it is refused', async () => {
    fetchMock
      .mockResolvedValueOnce(token())
      .mockResolvedValueOnce(accepted())
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(token())
      .mockResolvedValueOnce(accepted());

    const mail = transport();
    await mail.sendMail(message);
    await expect(mail.sendMail(message)).rejects.toThrow('401');
    await mail.sendMail(message);

    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it("passes on Microsoft's reason when signing in or sending fails", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json(
        {
          error: 'invalid_client',
          error_description:
            'AADSTS7000215: Invalid client secret.\r\nTrace: 1',
        },
        { status: 401 },
      ),
    );
    await expect(transport().sendMail(message)).rejects.toThrow(
      /AADSTS7000215: Invalid client secret\.$/,
    );

    fetchMock.mockResolvedValueOnce(token()).mockResolvedValueOnce(
      Response.json(
        {
          error: { code: 'ErrorAccessDenied', message: 'Access is denied.' },
        },
        { status: 403 },
      ),
    );
    await expect(transport().sendMail(message)).rejects.toThrow(
      'ErrorAccessDenied: Access is denied.',
    );
  });

  it('fails without a readable client secret, rather than dropping the email', async () => {
    await expect(transport(null).sendMail(message)).rejects.toThrow(
      /client secret/,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
