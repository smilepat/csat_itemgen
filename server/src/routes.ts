import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { sheetsClient, SHEETS } from './sheets/client';
import {
  ItemRequest,
  RequestStatus,
  P_NUMBER_DEFAULTS,
  itemRequestToRow,
  ITEM_REQUEST_COLUMNS,
} from './sheets/schema';
import { runPipeline, normalizeRequest } from './pipeline/runOne';

const router = Router();

/**
 * Health check endpoint
 */
router.get('/health', (req: Request, res: Response) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

/**
 * Get all P-number defaults
 */
router.get('/p-defaults', (req: Request, res: Response) => {
  res.json(P_NUMBER_DEFAULTS);
});

/**
 * Create a new item request
 */
router.post('/requests', async (req: Request, res: Response) => {
  try {
    const { p_no, topic, target_ds_min, target_ds_max, tdp_profile_id, constraints } = req.body;

    if (!p_no) {
      return res.status(400).json({ error: 'p_no is required' });
    }

    const request = normalizeRequest({
      p_no,
      topic,
      target_ds_min,
      target_ds_max,
      tdp_profile_id,
      constraints_json: constraints ? JSON.stringify(constraints) : undefined,
    });

    await sheetsClient.appendRow(SHEETS.ITEM_REQUEST, itemRequestToRow(request));

    res.status(201).json({
      message: 'Request created',
      request_id: request.request_id,
      request,
    });
  } catch (error: any) {
    console.error('Error creating request:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * Get all requests
 */
router.get('/requests', async (req: Request, res: Response) => {
  try {
    const status = req.query.status as RequestStatus | undefined;
    const requests = await sheetsClient.getRowsAsObjects<ItemRequest>(SHEETS.ITEM_REQUEST);

    let filtered = requests;
    if (status) {
      filtered = requests.filter(r => r.status === status);
    }

    res.json(filtered);
  } catch (error: any) {
    console.error('Error fetching requests:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * Get a specific request
 */
router.get('/requests/:id', async (req: Request, res: Response) => {
  try {
    const requests = await sheetsClient.getRowsAsObjects<ItemRequest>(SHEETS.ITEM_REQUEST);
    const request = requests.find(r => r.request_id === req.params.id);

    if (!request) {
      return res.status(404).json({ error: 'Request not found' });
    }

    res.json(request);
  } catch (error: any) {
    console.error('Error fetching request:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * Run the pipeline for the next queued request
 */
router.post('/run-one', async (req: Request, res: Response) => {
  try {
    // Find next QUEUED request
    const requests = await sheetsClient.getRowsAsObjects<ItemRequest>(SHEETS.ITEM_REQUEST);
    const queued = requests.find(r => r.status === 'QUEUED');

    if (!queued) {
      return res.status(404).json({ error: 'No queued requests found' });
    }

    // Update status to RUNNING
    const rowIndex = await sheetsClient.findRowIndex(SHEETS.ITEM_REQUEST, 0, queued.request_id);
    if (rowIndex >= 0) {
      const headers = await sheetsClient.getHeaders(SHEETS.ITEM_REQUEST);
      const statusColIndex = headers.indexOf('status');
      const statusCol = String.fromCharCode(65 + statusColIndex); // Convert to column letter
      await sheetsClient.updateCell(SHEETS.ITEM_REQUEST, statusCol, rowIndex, 'RUNNING');
    }

    // Run pipeline
    const result = await runPipeline(queued);

    // Update final status
    if (rowIndex >= 0) {
      const headers = await sheetsClient.getHeaders(SHEETS.ITEM_REQUEST);
      const statusColIndex = headers.indexOf('status');
      const statusCol = String.fromCharCode(65 + statusColIndex);
      await sheetsClient.updateCell(
        SHEETS.ITEM_REQUEST,
        statusCol,
        rowIndex,
        result.success ? 'DONE' : 'FAIL'
      );

      // Update attempt count
      const attemptColIndex = headers.indexOf('attempt_count');
      const attemptCol = String.fromCharCode(65 + attemptColIndex);
      await sheetsClient.updateCell(SHEETS.ITEM_REQUEST, attemptCol, rowIndex, result.total_attempts);

      // Update error info if failed
      if (!result.success) {
        const errorCodeColIndex = headers.indexOf('last_error_code');
        const errorMsgColIndex = headers.indexOf('last_error_msg');
        if (errorCodeColIndex >= 0) {
          await sheetsClient.updateCell(
            SHEETS.ITEM_REQUEST,
            String.fromCharCode(65 + errorCodeColIndex),
            rowIndex,
            result.error_code || ''
          );
        }
        if (errorMsgColIndex >= 0) {
          await sheetsClient.updateCell(
            SHEETS.ITEM_REQUEST,
            String.fromCharCode(65 + errorMsgColIndex),
            rowIndex,
            result.error_msg || ''
          );
        }
      }
    }

    res.json(result);
  } catch (error: any) {
    console.error('Error running pipeline:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * Run pipeline for a specific request ID
 */
router.post('/run/:id', async (req: Request, res: Response) => {
  try {
    const requests = await sheetsClient.getRowsAsObjects<ItemRequest>(SHEETS.ITEM_REQUEST);
    const request = requests.find(r => r.request_id === req.params.id);

    if (!request) {
      return res.status(404).json({ error: 'Request not found' });
    }

    if (request.status === 'RUNNING') {
      return res.status(409).json({ error: 'Request is already running' });
    }

    // Update status to RUNNING
    const rowIndex = await sheetsClient.findRowIndex(SHEETS.ITEM_REQUEST, 0, request.request_id);
    if (rowIndex >= 0) {
      const headers = await sheetsClient.getHeaders(SHEETS.ITEM_REQUEST);
      const statusColIndex = headers.indexOf('status');
      const statusCol = String.fromCharCode(65 + statusColIndex);
      await sheetsClient.updateCell(SHEETS.ITEM_REQUEST, statusCol, rowIndex, 'RUNNING');
    }

    // Run pipeline
    const result = await runPipeline(request);

    // Update final status
    if (rowIndex >= 0) {
      const headers = await sheetsClient.getHeaders(SHEETS.ITEM_REQUEST);
      const statusColIndex = headers.indexOf('status');
      const statusCol = String.fromCharCode(65 + statusColIndex);
      await sheetsClient.updateCell(
        SHEETS.ITEM_REQUEST,
        statusCol,
        rowIndex,
        result.success ? 'DONE' : 'FAIL'
      );
    }

    res.json(result);
  } catch (error: any) {
    console.error('Error running pipeline:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * Get generated items
 */
router.get('/items', async (req: Request, res: Response) => {
  try {
    const items = await sheetsClient.getRowsAsObjects(SHEETS.ITEM_OUTPUT);
    res.json(items);
  } catch (error: any) {
    console.error('Error fetching items:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * Get a specific generated item
 */
router.get('/items/:requestId', async (req: Request, res: Response) => {
  try {
    const items = await sheetsClient.getRowsAsObjects<{ request_id: string; item_json: string }>(SHEETS.ITEM_OUTPUT);
    const item = items.find(i => i.request_id === req.params.requestId);

    if (!item) {
      return res.status(404).json({ error: 'Item not found' });
    }

    res.json({
      ...item,
      item: JSON.parse(item.item_json),
    });
  } catch (error: any) {
    console.error('Error fetching item:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * Get logs for a request
 */
router.get('/logs/:requestId', async (req: Request, res: Response) => {
  try {
    const logs = await sheetsClient.getRowsAsObjects(SHEETS.LOGS);
    const filtered = logs.filter((l: any) => l.request_id === req.params.requestId);
    res.json(filtered);
  } catch (error: any) {
    console.error('Error fetching logs:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * Get metrics for a request
 */
router.get('/metrics/:requestId', async (req: Request, res: Response) => {
  try {
    const metrics = await sheetsClient.getRowsAsObjects(SHEETS.METRICS);
    const found = metrics.find((m: any) => m.request_id === req.params.requestId);

    if (!found) {
      return res.status(404).json({ error: 'Metrics not found' });
    }

    res.json(found);
  } catch (error: any) {
    console.error('Error fetching metrics:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * Get all metrics (for analysis)
 */
router.get('/metrics', async (req: Request, res: Response) => {
  try {
    const metrics = await sheetsClient.getRowsAsObjects(SHEETS.METRICS);
    res.json(metrics);
  } catch (error: any) {
    console.error('Error fetching metrics:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * Get TDP presets
 */
router.get('/tdp-presets', async (req: Request, res: Response) => {
  try {
    const presets = await sheetsClient.getRowsAsObjects(SHEETS.TDP_PRESETS);
    res.json(presets);
  } catch (error: any) {
    console.error('Error fetching TDP presets:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * Get error statistics
 */
router.get('/stats/errors', async (req: Request, res: Response) => {
  try {
    const logs = await sheetsClient.getRowsAsObjects<{ error_code: string }>(SHEETS.LOGS);

    const errorCounts: Record<string, number> = {};
    for (const log of logs) {
      if (log.error_code) {
        errorCounts[log.error_code] = (errorCounts[log.error_code] || 0) + 1;
      }
    }

    // Sort by count descending
    const sorted = Object.entries(errorCounts)
      .sort((a, b) => b[1] - a[1])
      .map(([code, count]) => ({ error_code: code, count }));

    res.json(sorted);
  } catch (error: any) {
    console.error('Error fetching error stats:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * Get success rate statistics
 */
router.get('/stats/success-rate', async (req: Request, res: Response) => {
  try {
    const metrics = await sheetsClient.getRowsAsObjects<{ final_result: string; total_llm_calls: string }>(SHEETS.METRICS);

    const total = metrics.length;
    const passed = metrics.filter(m => m.final_result === 'PASS').length;
    const failed = total - passed;

    const totalAttempts = metrics.reduce((sum, m) => sum + (parseInt(m.total_llm_calls) || 0), 0);
    const avgAttempts = total > 0 ? totalAttempts / total : 0;

    res.json({
      total,
      passed,
      failed,
      success_rate: total > 0 ? (passed / total * 100).toFixed(2) + '%' : 'N/A',
      avg_attempts: avgAttempts.toFixed(2),
    });
  } catch (error: any) {
    console.error('Error fetching success rate:', error);
    res.status(500).json({ error: error.message });
  }
});

export default router;
