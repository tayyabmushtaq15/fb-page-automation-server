import axios, { AxiosInstance } from 'axios';
import FormData from 'form-data';
import fs from 'fs';

const GRAPH_API_BASE = 'https://graph.facebook.com/v18.0';

class FacebookService {
  private api: AxiosInstance;

  constructor() {
    this.api = axios.create({
      baseURL: GRAPH_API_BASE,
      timeout: 30000,
    });
  }

  /**
   * Fetch user's managed pages
   */
  async getUserPages(accessToken: string): Promise<any[]> {
    try {
      console.log('Fetching user pages with access token...');
      const response = await this.api.get('/me/accounts', {
        params: {
          access_token: accessToken,
          fields: 'id,name,access_token,category',
        },
      });

      console.log('Facebook API response:', JSON.stringify(response.data, null, 2));
      
      const pages = response.data.data || [];
      console.log(`Found ${pages.length} managed pages`);
      
      if (pages.length === 0) {
        console.warn('No pages returned. This could mean:');
        console.warn('1. User is not an admin of any pages');
        console.warn('2. pages_show_list permission not granted');
        console.warn('3. Pages need to be explicitly granted access');
      }
      
      return pages;
    } catch (error: any) {
      console.error('Error fetching user pages:', error.response?.data || error.message);
      const errorDetails = error.response?.data?.error || {};
      console.error('Full error details:', JSON.stringify(errorDetails, null, 2));
      throw new Error(
        `Failed to fetch user pages: ${errorDetails.message || error.message}`
      );
    }
  }

  /**
   * Get user info from Facebook
   */
  async getUserInfo(accessToken: string): Promise<any> {
    try {
      const response = await this.api.get('/me', {
        params: {
          access_token: accessToken,
          fields: 'id,name,email',
        },
      });

      return response.data;
    } catch (error: any) {
      console.error('Error fetching user info:', error.response?.data || error.message);
      throw new Error('Failed to fetch user info from Facebook');
    }
  }

  /**
   * Verify if user is admin of a page
   */
  async verifyPageAdmin(pageId: string, userAccessToken: string): Promise<boolean> {
    try {
      const response = await this.api.get(`/${pageId}`, {
        params: {
          access_token: userAccessToken,
          fields: 'id',
        },
      });

      return !!response.data.id;
    } catch (error: any) {
      console.error('Error verifying page admin:', error.response?.data || error.message);
      return false;
    }
  }

  /**
   * Post to page feed (text/link only)
   */
  async postToFeed(
    pageId: string,
    pageAccessToken: string,
    data: {
      message?: string;
      link?: string;
    }
  ): Promise<any> {
    try {
      const params: any = {
        access_token: pageAccessToken,
      };

      if (data.message) {
        params.message = data.message;
      }

      if (data.link) {
        params.link = data.link;
      }

      const response = await this.api.post(`/${pageId}/feed`, null, {
        params,
      });

      return response.data;
    } catch (error: any) {
      console.error('Error posting to feed:', error.response?.data || error.message);
      throw new Error(
        error.response?.data?.error?.message || 'Failed to post to Facebook feed'
      );
    }
  }

  /**
   * Post photo to page
   */
  async postPhoto(
    pageId: string,
    pageAccessToken: string,
    imagePath: string,
    caption?: string
  ): Promise<any> {
    try {
      const formData = new FormData();
      formData.append('source', fs.createReadStream(imagePath));
      formData.append('access_token', pageAccessToken);

      if (caption) {
        formData.append('message', caption);
      }

      const response = await this.api.post(`/${pageId}/photos`, formData, {
        headers: {
          ...formData.getHeaders(),
        },
        maxContentLength: Infinity,
        maxBodyLength: Infinity,
      });

      return response.data;
    } catch (error: any) {
      console.error('Error posting photo:', error.response?.data || error.message);
      throw new Error(
        error.response?.data?.error?.message || 'Failed to post photo to Facebook'
      );
    }
  }

  /**
   * Exchange authorization code for access token
   */
  async exchangeCodeForToken(
    code: string,
    redirectUri: string
  ): Promise<{ access_token: string; expires_in?: number }> {
    try {
      const response = await axios.get(`${GRAPH_API_BASE}/oauth/access_token`, {
        params: {
          client_id: process.env.FACEBOOK_APP_ID,
          client_secret: process.env.FACEBOOK_APP_SECRET,
          redirect_uri: redirectUri,
          code,
        },
      });

      return response.data;
    } catch (error: any) {
      const errorData = error.response?.data?.error || {};
      console.error('Error exchanging code for token:', errorData);
      
      // Create a custom error with the Facebook error code
      const customError: any = new Error(
        errorData.message || 'Failed to exchange authorization code for access token'
      );
      customError.facebookError = errorData;
      customError.code = errorData.code;
      customError.error_subcode = errorData.error_subcode;
      
      throw customError;
    }
  }
}

export default new FacebookService();

