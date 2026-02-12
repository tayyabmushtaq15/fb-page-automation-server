import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import User from '../models/User.model';
import Page from '../models/Page.model';
import facebookService from '../services/facebook.service';
import { encryptToken } from '../services/encryption.service';

export const initiateFacebookAuth = (req: Request, res: Response): void => {
  try {
    const appId = process.env.FACEBOOK_APP_ID;
    const redirectUri = process.env.FACEBOOK_REDIRECT_URI;

    if (!appId || !redirectUri) {
      res.status(500).json({ error: 'Facebook app configuration missing' });
      return;
    }

    // Request permissions
    // Note: For development mode, you may need to add these permissions in App Dashboard
    // Go to: App Dashboard → Products → Facebook Login → Settings → Permissions
    // Add: email, pages_show_list, pages_read_engagement, pages_manage_posts
    // Important: pages_show_list is required to see the list of pages
    const scopes = [
      'email',
      'pages_show_list',  // Required to list pages
      'pages_read_engagement',
      'pages_manage_posts',
    ].join(',');
    
    console.log('Requesting scopes:', scopes);

    const authUrl = `https://www.facebook.com/v18.0/dialog/oauth?client_id=${appId}&redirect_uri=${encodeURIComponent(
      redirectUri
    )}&scope=${scopes}&response_type=code`;

    res.json({ authUrl });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to initiate authentication' });
  }
};

export const handleFacebookCallback = async (req: Request, res: Response): Promise<void> => {
  try {
    const { code, error: oauthError, error_reason } = req.query;

    // Handle OAuth errors from Facebook
    if (oauthError) {
      const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
      res.redirect(`${frontendUrl}/login?error=${encodeURIComponent(oauthError as string)}`);
      return;
    }

    if (!code || typeof code !== 'string') {
      res.status(400).json({ error: 'Authorization code is required' });
      return;
    }

    const redirectUri = process.env.FACEBOOK_REDIRECT_URI;
    if (!redirectUri) {
      res.status(500).json({ error: 'Redirect URI not configured' });
      return;
    }

    // Exchange code for access token
    let tokenData;
    let userAccessToken;
    try {
      tokenData = await facebookService.exchangeCodeForToken(code, redirectUri);
      userAccessToken = tokenData.access_token;
    } catch (error: any) {
      console.log('Caught error in callback:', {
        code: error.code,
        error_subcode: error.error_subcode,
        message: error.message,
        facebookError: error.facebookError
      });
      
      // Handle "code already used" error (code 100, error_subcode 36009)
      if ((error.code === 100 && error.error_subcode === 36009) || 
          (error.facebookError?.code === 100 && error.facebookError?.error_subcode === 36009) ||
          error.message?.includes('authorization code has been used')) {
        const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
        console.log('Redirecting to login with code_used error');
        res.redirect(`${frontendUrl}/login?error=code_used&message=${encodeURIComponent('Authorization code was already used. Please try logging in again.')}`);
        return;
      }
      // Handle other OAuth errors
      if (error.code === 100 || error.facebookError?.code === 100) {
        const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
        console.log('Redirecting to login with oauth_error');
        res.redirect(`${frontendUrl}/login?error=oauth_error&message=${encodeURIComponent(error.message || 'Authentication failed. Please try again.')}`);
        return;
      }
      // Re-throw if not a handled error
      console.error('Unhandled error in callback:', error);
      throw error;
    }

    // Fetch user info
    console.log('Fetching user info...');
    const userInfo = await facebookService.getUserInfo(userAccessToken);
    console.log('User info:', { id: userInfo.id, name: userInfo.name, email: userInfo.email });

    // Fetch user's managed pages
    console.log('Fetching user pages...');
    let pages;
    try {
      pages = await facebookService.getUserPages(userAccessToken);
      console.log('Pages fetched successfully:', pages.map((p: any) => ({ id: p.id, name: p.name })));
    } catch (error: any) {
      console.error('Error fetching pages:', error);
      res.status(500).json({
        error: 'Failed to fetch your pages. Please ensure you are an admin of at least one Facebook page.',
        details: error.message,
        debug: process.env.NODE_ENV === 'development' ? error.stack : undefined,
      });
      return;
    }

    if (!pages || pages.length === 0) {
      res.status(403).json({
        error: 'No managed pages found. You must be an admin of at least one Facebook page.',
        help: 'To use this app, you need to: 1) Create a Facebook Page, or 2) Be added as an admin to an existing page.',
      });
      return;
    }

    // Find or create user
    let user = await User.findOne({ facebookUserId: userInfo.id });

    if (user) {
      // Update existing user
      user.accessToken = userAccessToken;
      user.email = userInfo.email || user.email;
      user.name = userInfo.name || user.name;
      await user.save();
    } else {
      // Create new user
      user = await User.create({
        facebookUserId: userInfo.id,
        email: userInfo.email,
        name: userInfo.name,
        accessToken: userAccessToken,
      });
    }

    // Update or create pages
    for (const page of pages) {
      const encryptedToken = encryptToken(page.access_token);

      await Page.findOneAndUpdate(
        { pageId: page.id },
        {
          userId: user._id,
          pageId: page.id,
          pageName: page.name,
          pageAccessTokenEncrypted: encryptedToken,
        },
        { upsert: true, new: true }
      );
    }

    // Generate JWT token
    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret) {
      res.status(500).json({ error: 'JWT secret not configured' });
      return;
    }

    const token = jwt.sign({ userId: user._id.toString() }, jwtSecret, {
      expiresIn: '7d',
    });

    // Redirect to frontend with token
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
    res.redirect(`${frontendUrl}/callback?token=${token}`);
  } catch (error: any) {
    console.error('Auth callback error:', error);
    res.status(500).json({ error: error.message || 'Authentication failed' });
  }
};

export const logout = (req: Request, res: Response): void => {
  res.json({ message: 'Logged out successfully' });
};

export const getCurrentUser = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = (req as any).userId;

    if (!userId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const user = await User.findById(userId).select('-accessToken');

    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    res.json(user);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to fetch user' });
  }
};

