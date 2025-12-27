import { google, sheets_v4 } from 'googleapis';

// Sheet names as constants
export const SHEETS = {
  ITEM_REQUEST: 'ITEM_REQUEST',
  TDP_PRESETS: 'TDP_PRESETS',
  BLUEPRINT: 'BLUEPRINT',
  ITEM_OUTPUT: 'ITEM_OUTPUT',
  LOGS: 'LOGS',
  METRICS: 'METRICS',
} as const;

export type SheetName = typeof SHEETS[keyof typeof SHEETS];

class GoogleSheetsClient {
  private sheets: sheets_v4.Sheets | null = null;
  private spreadsheetId: string;

  constructor() {
    this.spreadsheetId = process.env.SPREADSHEET_ID || '';
  }

  async initialize(): Promise<void> {
    const auth = new google.auth.GoogleAuth({
      credentials: {
        client_email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
        private_key: process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
      },
      scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    });

    this.sheets = google.sheets({ version: 'v4', auth });
  }

  private ensureInitialized(): sheets_v4.Sheets {
    if (!this.sheets) {
      throw new Error('GoogleSheetsClient not initialized. Call initialize() first.');
    }
    return this.sheets;
  }

  async getRows(sheetName: SheetName, range?: string): Promise<any[][]> {
    const sheets = this.ensureInitialized();
    const fullRange = range ? `${sheetName}!${range}` : sheetName;

    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: this.spreadsheetId,
      range: fullRange,
    });

    return response.data.values || [];
  }

  async getRowsAsObjects<T extends Record<string, any>>(sheetName: SheetName): Promise<T[]> {
    const rows = await this.getRows(sheetName);
    if (rows.length < 2) return [];

    const headers = rows[0];
    return rows.slice(1).map((row) => {
      const obj: Record<string, any> = {};
      headers.forEach((header: string, index: number) => {
        obj[header] = row[index] ?? '';
      });
      return obj as T;
    });
  }

  async appendRow(sheetName: SheetName, values: any[]): Promise<void> {
    const sheets = this.ensureInitialized();

    await sheets.spreadsheets.values.append({
      spreadsheetId: this.spreadsheetId,
      range: sheetName,
      valueInputOption: 'USER_ENTERED',
      requestBody: {
        values: [values],
      },
    });
  }

  async updateRow(sheetName: SheetName, rowIndex: number, values: any[]): Promise<void> {
    const sheets = this.ensureInitialized();

    // rowIndex is 0-based for data rows (excluding header)
    // Sheet rows are 1-based, and row 1 is header, so data starts at row 2
    const sheetRowNumber = rowIndex + 2;

    await sheets.spreadsheets.values.update({
      spreadsheetId: this.spreadsheetId,
      range: `${sheetName}!A${sheetRowNumber}`,
      valueInputOption: 'USER_ENTERED',
      requestBody: {
        values: [values],
      },
    });
  }

  async updateCell(sheetName: SheetName, column: string, rowIndex: number, value: any): Promise<void> {
    const sheets = this.ensureInitialized();
    const sheetRowNumber = rowIndex + 2;

    await sheets.spreadsheets.values.update({
      spreadsheetId: this.spreadsheetId,
      range: `${sheetName}!${column}${sheetRowNumber}`,
      valueInputOption: 'USER_ENTERED',
      requestBody: {
        values: [[value]],
      },
    });
  }

  async findRowIndex(sheetName: SheetName, columnIndex: number, value: string): Promise<number> {
    const rows = await this.getRows(sheetName);
    // Skip header row
    for (let i = 1; i < rows.length; i++) {
      if (rows[i][columnIndex] === value) {
        return i - 1; // Return 0-based data row index
      }
    }
    return -1;
  }

  async getHeaders(sheetName: SheetName): Promise<string[]> {
    const rows = await this.getRows(sheetName, 'A1:Z1');
    return rows[0] || [];
  }
}

export const sheetsClient = new GoogleSheetsClient();
export default sheetsClient;
